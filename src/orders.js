import { json, sha256Hex, nowIso, cents, idFromUtm, fbclidFromFbc, clip, safeEqual, setHealth } from "./util.js";
import { firePurchase } from "./pixels.js";

const STATUS = {
  waiting_payment: "pending", pending: "pending", paid: "approved", approved: "approved",
  refused: "refused", refunded: "refunded", chargedback: "chargeback", chargeback: "chargeback",
};
// Ordem: um aviso atrasado nunca "volta" um pedido pago para pendente
const RANK = { pending: 1, refused: 2, approved: 3, refunded: 4, chargeback: 5 };
const METHOD = { pix: "pix", credit_card: "card", card: "card", boleto: "boleto", billet: "boleto" };
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "src", "sck"];

/** "2026-12-15 18:00:00" (UTC, formato Utmify) ou ISO → ISO */
function toIso(v) {
  if (!v) return null;
  const s = String(v).trim();
  const d = new Date(/T/.test(s) ? s : s.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const kw = (s) => String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const hits = (text, words) => words.some((w) => text.includes(w));

/** Converte o JSON no formato da API da Utmify (o mesmo que o site já manda) para o nosso pedido. */
export function normalizeUtmify(b) {
  const tp = b.trackingParameters || {};
  const utms = Object.fromEntries(UTM_KEYS.map((k) => [k, clip(tp[k], 300) || null]));
  const products = Array.isArray(b.products) ? b.products : [];
  const gross = cents(b.commission?.totalPriceInCents ?? products.reduce((s, p) => s + cents(p.priceInCents) * (p.quantity || 1), 0));
  const fee = cents(b.commission?.gatewayFeeInCents);
  return {
    platform: clip(b.platform || "site", 40).toLowerCase(),
    platformLabel: clip(b.platform || "Site", 40),
    orderId: clip(b.orderId, 120),
    status: STATUS[String(b.status || "").toLowerCase()] || "pending",
    method: METHOD[String(b.paymentMethod || "").toLowerCase()] || "other",
    gross, fee,
    net: b.commission?.userCommissionInCents != null ? cents(b.commission.userCommissionInCents) : gross - fee,
    createdAt: toIso(b.createdAt) || nowIso(),
    approvedAt: toIso(b.approvedDate),
    refundedAt: toIso(b.refundedAt),
    email: b.customer?.email ? String(b.customer.email).trim().toLowerCase().slice(0, 200) : null,
    name: clip(b.customer?.name, 120),
    phone: b.customer?.phone ? String(b.customer.phone).replace(/\D/g, "").slice(0, 20) : null,
    utms,
    fbc: clip(b.fbc, 300), fbp: clip(b.fbp, 120), visitorId: clip(b.visitorId, 80),
    kind: b.kind === "upsell" ? "upsell" : null,
    isTest: b.isTest ? 1 : 0,
    items: products.map((p) => ({
      productId: clip(p.id, 120), name: clip(p.name, 200), qty: Math.max(1, cents(p.quantity) || 1),
      price: cents(p.priceInCents), role: ["main", "bump", "upsell", "gift"].includes(p.role) ? p.role : null,
      hint: `${p.id || ""} ${p.name || ""} ${p.planName || ""}`.toLowerCase(),
    })),
  };
}

// Pistas no nome/id/plano do produto
const RX_UPSELL = /(upsell|up[\s_-]sell|downsell|down[\s_-]sell|p[oó]s[\s_-]?compra|one[\s_-]?click|1[\s_-]?click|oferta[\s_-]especial|upgrade)/;
const RX_BUMP = /(order[\s_-]?bump|(^|[^a-z])bump|(^|[^a-z])ob[\s_-])/;
export const productKey = (platform, it) => `${platform}:${String(it.name || it.productId || "produto").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 160)}`;
const shift = (isoStr, min) => new Date(Date.parse(isoStr) + min * 60000).toISOString();

/** Oferta da loja (criada sozinha na primeira venda de cada "platform"). */
async function offerFor(env, o) {
  let offer = await env.DB.prepare("SELECT * FROM offers WHERE platform=?").bind(o.platform).first();
  if (!offer) {
    await env.DB.prepare("INSERT OR IGNORE INTO offers (name, platform) VALUES (?, ?)").bind(o.platformLabel || o.platform, o.platform).run();
    offer = await env.DB.prepare("SELECT * FROM offers WHERE platform=?").bind(o.platform).first();
  }
  return offer;
}

/**
 * Descobre sozinho o papel de cada item (principal, order bump, upsell, brinde) e se o pedido é um upsell:
 * 1) papel que o checkout mandou ou que o usuário travou no painel; 2) pistas no nome ("upsell", "bump"...);
 * 3) pedido separado do mesmo cliente até 60 min depois de uma compra paga, com produto diferente = upsell;
 * 4) no mesmo pedido, o item mais caro é o principal e os outros são order bumps.
 */
async function classify(env, o, id) {
  for (const it of o.items) it.key = productKey(o.platform, it);
  const keys = [...new Set(o.items.map((i) => i.key))];
  const known = keys.length
    ? (await env.DB.prepare(`SELECT key, role, role_locked, offer_id FROM products WHERE key IN (${keys.map(() => "?").join(",")})`).bind(...keys).all()).results
    : [];
  const byKey = new Map(known.map((k) => [k.key, k]));

  // Upsell: outro pedido pago do mesmo cliente nos 60 min antes, com produtos diferentes
  let parent = null;
  if (o.kind !== "main" && (o.email || o.visitorId)) {
    const cand = await env.DB.prepare(
      `SELECT id FROM orders WHERE platform=?1 AND id<>?2 AND status='approved' AND kind='main'
         AND ((?3 IS NOT NULL AND email=?3) OR (?4 IS NOT NULL AND visitor_id=?4))
         AND created_at <= ?5 AND created_at >= ?6 ORDER BY created_at DESC LIMIT 1`,
    ).bind(o.platform, id, o.email, o.visitorId, o.createdAt, shift(o.createdAt, -60)).first();
    if (cand) {
      const { results: pk } = await env.DB.prepare("SELECT product_key FROM order_items WHERE order_id=?").bind(cand.id).all();
      const parentKeys = new Set(pk.map((r) => r.product_key));
      if (!keys.some((k) => parentKeys.has(k))) parent = cand.id;
    }
  }
  if (parent || o.kind === "upsell") o.kind = "upsell";
  o.parentId = parent;

  const paid = o.items.filter((i) => i.price > 0);
  const top = paid.reduce((a, b) => (b.price * b.qty > (a ? a.price * a.qty : -1) ? b : a), null);
  for (const it of o.items) {
    const k = byKey.get(it.key);
    if (k?.role_locked) it.role = k.role;
    else if (it.role) { /* veio do checkout */ }
    else if (it.price <= 0) it.role = "gift";
    else if (o.kind === "upsell" || RX_UPSELL.test(it.hint)) it.role = "upsell";
    else if (RX_BUMP.test(it.hint)) it.role = "bump";
    else it.role = it === top ? "main" : "bump";
  }
  // Pedido que só tem upsell é um pedido de upsell
  if (paid.length && paid.every((i) => i.role === "upsell")) o.kind = "upsell";
  if (!o.kind) o.kind = "main";

  // Oferta: a escolhida para o produto principal no painel, senão a da loja (ou a do pedido pai, no upsell)
  const mainItem = o.items.find((i) => i.role === "main") || paid[0];
  let offerId = mainItem ? byKey.get(mainItem.key)?.offer_id : null;
  if (!offerId && parent) offerId = (await env.DB.prepare("SELECT offer_id FROM orders WHERE id=?").bind(parent).first())?.offer_id;
  if (!offerId) offerId = (await offerFor(env, o))?.id ?? null;
  o.offerId = offerId;
  return o.items.map((it) =>
    env.DB.prepare(
      `INSERT INTO products (key, platform, name, role, last_price_cents, last_seen) VALUES (?,?,?,?,?,?)
       ON CONFLICT(key) DO UPDATE SET name=excluded.name, last_seen=excluded.last_seen,
         last_price_cents=CASE WHEN excluded.last_price_cents>0 THEN excluded.last_price_cents ELSE last_price_cents END,
         role=CASE WHEN role_locked=1 THEN role ELSE excluded.role END`,
    ).bind(it.key, o.platform, it.name || it.productId || "Produto", it.role, it.price, nowIso()));
}

/** Refaz taxa, custo, imposto e margem dos pedidos (depois de mudar custos ou taxas no painel). */
/** where usa ?4 em diante para os próprios valores (ex.: "id=?4"). */
export async function recomputeMargins(env, where = "1=1", binds = []) {
  const st = Object.fromEntries((await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('tax_pct','gw_pct','gw_fixed_cents')").all()).results.map((r) => [r.key, Number(r.value) || 0]));
  await env.DB.batch([
    env.DB.prepare(`UPDATE orders SET
      cost_cents = (SELECT COALESCE(ROUND(SUM(i.qty * COALESCE(p.cost_cents, i.price_cents * COALESCE(f.product_cost_pct,0) / 100.0))),0)
                    FROM order_items i LEFT JOIN products p ON p.key=i.product_key LEFT JOIN offers f ON f.id=orders.offer_id WHERE i.order_id=orders.id),
      fee_est_cents = CASE WHEN fee_cents>0 OR net_cents<gross_cents THEN gross_cents-net_cents ELSE ROUND(gross_cents*?1/100.0)+?2 END,
      tax_cents = ROUND(gross_cents * COALESCE((SELECT NULLIF(tax_pct,0) FROM offers WHERE id=orders.offer_id), ?3) / 100.0)
      WHERE ${where}`).bind(st.gw_pct || 0, st.gw_fixed_cents || 0, st.tax_pct || 0, ...binds),
    env.DB.prepare(`UPDATE orders SET margin_cents = gross_cents - fee_est_cents - cost_cents - tax_cents WHERE ${where}`).bind(...(binds.length ? [null, null, null, ...binds] : [])),
  ]);
}

/** Descobre de qual anúncio veio: direto pela UTM, herdado de um pedido anterior do mesmo e-mail, ou pela visita. */
async function attribute(env, o) {
  o.campaignId = idFromUtm(o.utms.utm_campaign);
  o.adsetId = idFromUtm(o.utms.utm_medium);
  o.adId = idFromUtm(o.utms.utm_content);
  if (o.adId) { o.attribution = "direct"; return; }

  if (o.email) {
    const prev = await env.DB.prepare(
      `SELECT utm_source, utm_medium, utm_campaign, utm_content, utm_term, src, sck, campaign_id, adset_id, ad_id
       FROM orders WHERE email=? AND ad_id IS NOT NULL AND created_at >= ? AND created_at <= ?
       ORDER BY created_at DESC LIMIT 1`,
    ).bind(o.email, shift(o.createdAt, -7 * 1440), o.createdAt).first();
    if (prev) {
      for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "src", "sck"]) o.utms[k] = o.utms[k] || prev[k];
      Object.assign(o, { campaignId: prev.campaign_id, adsetId: prev.adset_id, adId: prev.ad_id, attribution: "inherited" });
      return;
    }
  }

  const fbclid = fbclidFromFbc(o.fbc);
  let visit = null;
  if (o.visitorId) visit = await env.DB.prepare("SELECT * FROM visits WHERE visitor_id=?").bind(o.visitorId).first();
  if (!visit && fbclid) visit = await env.DB.prepare("SELECT * FROM visits WHERE fbclid=? ORDER BY last_at DESC LIMIT 1").bind(fbclid).first();
  if (!visit && o.fbp) visit = await env.DB.prepare("SELECT * FROM visits WHERE fbp=? ORDER BY last_at DESC LIMIT 1").bind(o.fbp).first();
  if (visit?.ad_id) {
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) o.utms[k] = o.utms[k] || visit[k];
    Object.assign(o, { campaignId: visit.campaign_id, adsetId: visit.adset_id, adId: visit.ad_id, attribution: "visit" });
    o.visitorId = o.visitorId || visit.visitor_id;
    return;
  }
  if (visit) o.visitorId = o.visitorId || visit.visitor_id;
  o.attribution = "none";
}

export async function saveOrder(env, o) {
  const id = `${o.platform}:${o.orderId}`;
  const cur = await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(id).first();
  if (cur && (RANK[cur.status] || 0) > (RANK[o.status] || 0)) return { id, skipped: "older_status" };
  if (cur?.ad_id && !idFromUtm(o.utms.utm_content)) {
    // Atualização de um pedido que já tem origem: mantém a origem descoberta antes
    for (const k of UTM_KEYS) o.utms[k] = o.utms[k] || cur[k];
    Object.assign(o, { campaignId: cur.campaign_id, adsetId: cur.adset_id, adId: cur.ad_id, attribution: cur.attribution });
    o.visitorId = o.visitorId || cur.visitor_id;
  } else {
    await attribute(env, o);
  }
  const productStmts = await classify(env, o, id);

  const unpaid = o.status === "pending" || o.status === "refused";
  const u = o.utms;
  const stmts = [
    env.DB.prepare(
      `INSERT INTO orders (id, platform, offer_id, status, method, gross_cents, fee_cents, net_cents, kind, created_at, approved_at, refunded_at,
         email, name, phone, utm_source, utm_medium, utm_campaign, utm_content, utm_term, src, sck, campaign_id, adset_id, ad_id,
         fbc, fbp, visitor_id, attribution, is_test, updated_at, parent_id)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27,?28,?29,?30,?31,?32)
       ON CONFLICT(id) DO UPDATE SET offer_id=?3, status=?4, method=?5, gross_cents=?6, fee_cents=?7, net_cents=?8, kind=?9,
         approved_at=COALESCE(?11, approved_at), refunded_at=COALESCE(?12, refunded_at), email=COALESCE(?13, email),
         name=?14, phone=?15, utm_source=?16, utm_medium=?17, utm_campaign=?18, utm_content=?19, utm_term=?20, src=?21, sck=?22,
         campaign_id=?23, adset_id=?24, ad_id=?25, fbc=COALESCE(?26, fbc), fbp=COALESCE(?27, fbp), visitor_id=COALESCE(?28, visitor_id),
         attribution=?29, is_test=?30, updated_at=?31, parent_id=COALESCE(?32, parent_id)`,
    ).bind(
      id, o.platform, o.offerId, o.status, o.method, o.gross, o.fee, o.net, o.kind, o.createdAt,
      o.approvedAt || (o.status === "approved" ? nowIso() : null), o.refundedAt,
      o.email, unpaid ? o.name : null, unpaid ? o.phone : null,
      u.utm_source, u.utm_medium, u.utm_campaign, u.utm_content, u.utm_term, u.src, u.sck,
      o.campaignId, o.adsetId, o.adId, o.fbc, o.fbp, o.visitorId, o.attribution, o.isTest, nowIso(), o.parentId,
    ),
    env.DB.prepare("DELETE FROM order_items WHERE order_id=?").bind(id),
    ...o.items.map((it) =>
      env.DB.prepare("INSERT INTO order_items (order_id, product_id, name, qty, price_cents, role, product_key) VALUES (?,?,?,?,?,?,?)")
        .bind(id, it.productId, it.name, it.qty, it.price, it.role, it.key)),
    ...productStmts,
  ];
  await env.DB.batch(stmts);
  await recomputeMargins(env, "id=?4", [id]);
  // Aprende o domínio da página desta oferta (para ligar campanhas sem venda à oferta certa)
  if (o.visitorId && o.offerId) {
    const v = await env.DB.prepare("SELECT host FROM visits WHERE visitor_id=?").bind(o.visitorId).first();
    if (v?.host) await env.DB.prepare(`UPDATE offers SET hosts = CASE WHEN hosts='' THEN ?1 ELSE hosts || ',' || ?1 END
      WHERE id=?2 AND (',' || hosts || ',') NOT LIKE '%,' || ?1 || ',%'`).bind(v.host, o.offerId).run();
  }
  return { id, status: o.status, attribution: o.attribution, kind: o.kind, offerId: o.offerId, items: o.items.map((i) => ({ name: i.name, role: i.role })) };
}

/** Chave do checkout: header x-api-token (igual à Utmify) ou ?k=. Vale o INGEST_KEY ou uma credencial criada no painel. */
async function checkKey(env, req, url) {
  const k = (req.headers.get("x-api-token") || url.searchParams.get("k") || "").trim();
  if (!k || k.length > 200) return null;
  if (env.INGEST_KEY && safeEqual(k, env.INGEST_KEY)) return "principal";
  const row = await env.DB.prepare("SELECT id, name FROM api_tokens WHERE token_hash=?").bind(await sha256Hex(`tok:${k}`)).first();
  if (!row) return null;
  await env.DB.prepare("UPDATE api_tokens SET last_used_at=? WHERE id=?").bind(nowIso(), row.id).run();
  return row.name;
}

/**
 * POST /api/orders e /api-credentials/orders — mesmo JSON da API da Utmify.
 * Para trocar a Utmify pelo Letalfy no checkout basta trocar o endereço e o token.
 */
export async function handleOrderWebhook(req, env, ctx) {
  const url = new URL(req.url);
  const who = await checkKey(env, req, url);
  if (!who) return new Response("Not found", { status: 404 });
  const raw = await req.text();
  if (raw.length > 100_000) return json({ error: "too_large" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400); }

  const hash = await sha256Hex(raw);
  const seen = await env.DB.prepare("INSERT OR IGNORE INTO webhook_seen(hash) VALUES (?)").bind(hash).run();
  if (!seen.meta.changes) return json({ ok: true, duplicate: true });

  const o = normalizeUtmify(body);
  if (!o.orderId) return json({ error: "missing_orderId" }, 400);
  const r = await saveOrder(env, o);
  await setHealth(env, `webhook:${o.platform}`, true, `último pedido ${o.status} (${who})`);
  if (!r.skipped) {
    const p = firePurchase(env, o, r, body).catch((e) => setHealth(env, "pixel:purchase", false, String(e).slice(0, 200)));
    if (ctx?.waitUntil) ctx.waitUntil(p); else await p;
  }
  return json({ ok: true, ...r });
}
