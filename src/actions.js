import { encrypt, randomHex } from "./crypto.js";
import { sha256Hex } from "./util.js";
import { recomputeMargins } from "./orders.js";
// Formulários do painel (POST). Todos conferem a origem e voltam para a página certa.
const back = (to) => new Response(null, { status: 303, headers: { location: to } });
export function sameOrigin(req) {
  const o = req.headers.get("origin");
  return !o || o === new URL(req.url).origin;
}
const forbid = () => new Response("Forbidden", { status: 403 });
const field = (f) => ({ t: (k, n = 300) => String(f.get(k) || "").trim().slice(0, n), pct: (k) => Math.min(100, Math.max(0, Number(f.get(k)) || 0)) });

export async function saveExpense(req, env) {
  if (!sameOrigin(req)) return forbid();
  const f = await req.formData(); const { t } = field(f);
  const cents = Math.round(Math.max(0, Number(f.get("amount")) || 0) * 100);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(t("date")) ? t("date") : new Date().toISOString().slice(0, 10);
  if (!t("name") || !cents) return new Response("Preencha descrição e valor", { status: 400 });
  await env.DB.prepare("INSERT INTO expenses (name, amount_cents, kind, date) VALUES (?,?,?,?)")
    .bind(t("name", 80), cents, t("kind") === "fixa" ? "fixa" : "avulsa", date).run();
  return back("/financeiro");
}

export async function deleteExpense(req, env) {
  if (!sameOrigin(req)) return forbid();
  const id = Number((await req.formData()).get("id"));
  if (id) await env.DB.prepare("DELETE FROM expenses WHERE id=?").bind(id).run();
  return back("/financeiro");
}

export async function saveConfig(req, env) {
  if (!sameOrigin(req)) return forbid();
  const v = String((await req.formData()).get("meta_accounts") || "").split(",").map((s) => s.replace(/[^0-9]/g, "")).filter(Boolean).join(",");
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('meta_accounts', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(v).run();
  return back("/config");
}

export function toggleTheme(req) {
  if (!sameOrigin(req)) return forbid();
  const light = (req.headers.get("cookie") || "").includes("lf_theme=light");
  const ref = req.headers.get("referer"); let to = "/";
  try { const u = new URL(ref); if (u.origin === new URL(req.url).origin) to = u.pathname + u.search; } catch {}
  return new Response(null, { status: 303, headers: { location: to, "set-cookie": `lf_theme=${light ? "dark" : "light"}; Max-Age=31536000; Path=/; Secure; SameSite=Lax` } });
}

// ---------- Pixels ----------

export async function savePixel(req, env) {
  if (!sameOrigin(req)) return forbid();
  const f = await req.formData(); const { t } = field(f);
  const id = /^[a-f0-9]{16}$/.test(t("id")) ? t("id") : null;
  const pixelId = t("pixel_id").replace(/\D/g, "");
  if (!t("name") || !/^\d{6,20}$/.test(pixelId)) return new Response("Preencha o nome e o ID do pixel (só números)", { status: 400 });
  const token = String(f.get("token") || "").trim();
  if (token && !/^[A-Za-z0-9_-]{20,600}$/.test(token)) return new Response("Token da API de Conversões inválido", { status: 400 });
  const pick = (k, allowed, d) => (allowed.includes(t(k)) ? t(k) : d);
  const vals = [
    t("name", 80), pixelId, Number(t("offer_id")) || null, t("products"),
    f.get("browser_pixel") ? 1 : 0, pick("ic_mode", ["off", "auto", "text"], "auto"), t("ic_texts"), t("checkout_urls") || "checkout",
    pick("purchase_mode", ["approved", "approved_pending"], "approved"), pick("value_mode", ["gross", "net"], "gross"),
    f.get("send_ip") ? 1 : 0, f.get("enabled") ? 1 : 0,
  ];
  const enc = token ? await encrypt(env, token) : null;
  if (id) {
    await env.DB.prepare(`UPDATE pixels SET name=?, pixel_id=?, offer_id=?, products=?, browser_pixel=?, ic_mode=?, ic_texts=?, checkout_urls=?,
      purchase_mode=?, value_mode=?, send_ip=?, enabled=?, token_enc=COALESCE(?, token_enc) WHERE id=?`).bind(...vals, enc, id).run();
  } else {
    await env.DB.prepare(`INSERT INTO pixels (name, pixel_id, offer_id, products, browser_pixel, ic_mode, ic_texts, checkout_urls,
      purchase_mode, value_mode, send_ip, enabled, token_enc, id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...vals, enc, randomHex(8)).run();
  }
  return back("/config?aba=pixels");
}

export async function deletePixel(req, env) {
  if (!sameOrigin(req)) return forbid();
  const id = String((await req.formData()).get("id") || "");
  if (/^[a-f0-9]{16}$/.test(id)) await env.DB.batch([
    env.DB.prepare("DELETE FROM pixels WHERE id=?").bind(id),
    env.DB.prepare("DELETE FROM capi_sent WHERE pixel=?").bind(id),
  ]);
  return back("/config?aba=pixels");
}

// ---------- Credenciais de API ----------
/** Cria a credencial e devolve o token uma única vez (não fica salvo em texto, só o hash). */
export async function createToken(req, env) {
  if (!sameOrigin(req)) return forbid();
  const name = String((await req.formData()).get("name") || "").trim().slice(0, 60);
  if (!name) return new Response("Dê um nome à credencial", { status: 400 });
  const token = `lf_${randomHex(20)}`;
  await env.DB.prepare("INSERT INTO api_tokens (id, name, token_hash) VALUES (?,?,?)").bind(randomHex(6), name, await sha256Hex(`tok:${token}`)).run();
  return { name, token };
}

export async function deleteToken(req, env) {
  if (!sameOrigin(req)) return forbid();
  const id = String((await req.formData()).get("id") || "");
  if (/^[a-f0-9]{12}$/.test(id)) await env.DB.prepare("DELETE FROM api_tokens WHERE id=?").bind(id).run();
  return back("/config?aba=api");
}

// ---------- Produtos, ofertas e taxas ----------
const money = (v) => { const t = String(v ?? "").trim().replace(/\./g, "").replace(",", "."); if (t === "") return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
const percent = (v) => { const t = String(v ?? "").trim().replace(",", "."); if (t === "") return null; const n = Number(t); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null; };

/** Papel, custo e oferta de um produto. Papel escolhido vale para as vendas antigas também. */
export async function saveProduct(req, env) {
  if (!sameOrigin(req)) return forbid();
  const f = await req.formData();
  const key = String(f.get("key") || "").slice(0, 220);
  const prod = await env.DB.prepare("SELECT * FROM products WHERE key=?").bind(key).first();
  if (!prod) return new Response("Produto não encontrado", { status: 404 });
  const role = String(f.get("role") || "auto");
  const cost = money(f.get("cost"));
  const offerId = Number(f.get("offer_id")) || null;
  const stmts = [env.DB.prepare("UPDATE products SET cost_cents=?, offer_id=? WHERE key=?").bind(cost, offerId, key)];
  if (["main", "bump", "upsell", "gift"].includes(role)) {
    stmts.push(env.DB.prepare("UPDATE products SET role=?, role_locked=1 WHERE key=?").bind(role, key));
    stmts.push(env.DB.prepare("UPDATE order_items SET role=? WHERE product_key=?").bind(role, key));
  } else {
    stmts.push(env.DB.prepare("UPDATE products SET role_locked=0 WHERE key=?").bind(key));
  }
  // Pedido só com upsell = pedido de upsell; com principal ou bump = venda principal
  stmts.push(env.DB.prepare(`UPDATE orders SET kind = CASE
      WHEN EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=orders.id AND i.price_cents>0 AND i.role IN ('main','bump')) THEN 'main'
      WHEN EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=orders.id AND i.role='upsell') THEN 'upsell' ELSE kind END
    WHERE id IN (SELECT order_id FROM order_items WHERE product_key=?)`).bind(key));
  if (offerId) {
    stmts.push(env.DB.prepare(`UPDATE orders SET offer_id=?1 WHERE id IN (SELECT order_id FROM order_items WHERE product_key=?2 AND role='main')
      OR parent_id IN (SELECT order_id FROM order_items WHERE product_key=?2 AND role='main')`).bind(offerId, key));
  }
  await env.DB.batch(stmts);
  await recomputeMargins(env, "id IN (SELECT order_id FROM order_items WHERE product_key=?4)", [key]);
  return back("/ofertas");
}

export async function editOffer(req, env) {
  if (!sameOrigin(req)) return forbid();
  const f = await req.formData();
  const id = Number(f.get("id"));
  if (!id) return back("/ofertas");
  await env.DB.prepare("UPDATE offers SET name=COALESCE(NULLIF(?, ''), name), tax_pct=?, campaign_keywords=? WHERE id=?")
    .bind(String(f.get("name") || "").trim().slice(0, 80), percent(f.get("tax_pct")) ?? 0, String(f.get("campaign_keywords") || "").slice(0, 300), id).run();
  await recomputeMargins(env, "offer_id=?4", [id]);
  return back("/ofertas");
}

export async function saveTaxes(req, env) {
  if (!sameOrigin(req)) return forbid();
  const f = await req.formData();
  const vals = [["tax_pct", percent(f.get("tax_pct"))], ["gw_pct", percent(f.get("gw_pct"))], ["gw_fixed_cents", money(f.get("gw_fixed"))]];
  await env.DB.batch(vals.map(([k, v]) => env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(k, String(v ?? 0))));
  await recomputeMargins(env);
  return back("/config?aba=taxas");
}
