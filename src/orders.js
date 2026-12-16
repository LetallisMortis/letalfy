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
      price: cents(p.priceInCents), role: ["main", "bump", "upsell"].includes(p.role) ? p.role : null,
    })),
  };
}

async function matchOffer(env, o) {
  const { results: offers } = await env.DB.prepare("SELECT * FROM offers").all();
  const prodText = o.items.map((i) => `${i.productId} ${i.name}`.toLowerCase()).join(" | ");
  let offer = offers.find((f) => kw(f.product_keywords).length && hits(prodText, kw(f.product_keywords)));
  if (!offer && o.campaignId) {
    const ent = await env.DB.prepare("SELECT name FROM meta_entities WHERE id=?").bind(o.campaignId).first();
    const camp = `${ent?.name || ""} ${o.utms.utm_campaign || ""}`.toLowerCase();
    offer = offers.find((f) => kw(f.campaign_keywords).length && hits(camp, kw(f.campaign_keywords)));
  }
  return offer || null;
}

/** Marca cada item como principal, bump ou upsell, e o pedido como principal ou upsell. */
function classify(o, offer) {
  const main = kw(offer?.main_keywords);
  for (const it of o.items) {
    if (it.role) continue;
    if (!main.length) it.role = "main";
    else it.role = hits(`${it.productId} ${it.name}`.toLowerCase(), main) ? "main" : "bump";
  }
  if (!o.kind) o.kind = o.items.some((i) => i.role === "main") || !o.items.length ? "main" : "upsell";
  if (o.kind === "upsell") for (const it of o.items) it.role = "upsell";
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
       FROM orders WHERE email=? AND ad_id IS NOT NULL AND created_at >= datetime(?, '-7 days')
       ORDER BY created_at DESC LIMIT 1`,
    ).bind(o.email, o.createdAt).first();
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
  const offer = await matchOffer(env, o);
  classify(o, offer);

  const unpaid = o.status === "pending" || o.status === "refused";
  const u = o.utms;
  const stmts = [
    env.DB.prepare(
      `INSERT INTO orders (id, platform, offer_id, status, method, gross_cents, fee_cents, net_cents, kind, created_at, approved_at, refunded_at,
         email, name, phone, utm_source, utm_medium, utm_campaign, utm_content, utm_term, src, sck, campaign_id, adset_id, ad_id,
         fbc, fbp, visitor_id, attribution, is_test, updated_at)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27,?28,?29,?30,?31)
       ON CONFLICT(id) DO UPDATE SET offer_id=?3, status=?4, method=?5, gross_cents=?6, fee_cents=?7, net_cents=?8, kind=?9,
         approved_at=COALESCE(?11, approved_at), refunded_at=COALESCE(?12, refunded_at), email=COALESCE(?13, email),
         name=?14, phone=?15, utm_source=?16, utm_medium=?17, utm_campaign=?18, utm_content=?19, utm_term=?20, src=?21, sck=?22,
         campaign_id=?23, adset_id=?24, ad_id=?25, fbc=COALESCE(?26, fbc), fbp=COALESCE(?27, fbp), visitor_id=COALESCE(?28, visitor_id),
         attribution=?29, is_test=?30, updated_at=?31`,
    ).bind(
      id, o.platform, offer?.id ?? null, o.status, o.method, o.gross, o.fee, o.net, o.kind, o.createdAt,
      o.approvedAt || (o.status === "approved" ? nowIso() : null), o.refundedAt,
      o.email, unpaid ? o.name : null, unpaid ? o.phone : null,
      u.utm_source, u.utm_medium, u.utm_campaign, u.utm_content, u.utm_term, u.src, u.sck,
      o.campaignId, o.adsetId, o.adId, o.fbc, o.fbp, o.visitorId, o.attribution, o.isTest, nowIso(),
    ),
    env.DB.prepare("DELETE FROM order_items WHERE order_id=?").bind(id),
    ...o.items.map((it) =>
      env.DB.prepare("INSERT INTO order_items (order_id, product_id, name, qty, price_cents, role) VALUES (?,?,?,?,?,?)")
        .bind(id, it.productId, it.name, it.qty, it.price, it.role)),
  ];
  await env.DB.batch(stmts);
  return { id, status: o.status, attribution: o.attribution, offer: offer?.name || null, offerId: offer?.id ?? null };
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
