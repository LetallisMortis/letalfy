import { encrypt, randomHex } from "./crypto.js";
import { sha256Hex } from "./util.js";
// Formulários do painel (POST). Todos conferem a origem e voltam para a página certa.
const back = (to) => new Response(null, { status: 303, headers: { location: to } });
export function sameOrigin(req) {
  const o = req.headers.get("origin");
  return !o || o === new URL(req.url).origin;
}
const forbid = () => new Response("Forbidden", { status: 403 });
const field = (f) => ({ t: (k, n = 300) => String(f.get(k) || "").trim().slice(0, n), pct: (k) => Math.min(100, Math.max(0, Number(f.get(k)) || 0)) });

export async function saveOffer(req, env) {
  if (!sameOrigin(req)) return forbid();
  const { t, pct } = field(await req.formData());
  if (!t("name")) return new Response("Nome obrigatório", { status: 400 });
  await env.DB.prepare("INSERT INTO offers (name, product_keywords, campaign_keywords, main_keywords, product_cost_pct, tax_pct, refund_pct) VALUES (?,?,?,?,?,?,?)")
    .bind(t("name", 80), t("product_keywords"), t("campaign_keywords"), t("main_keywords"), pct("product_cost_pct"), pct("tax_pct"), pct("refund_pct")).run();
  return back("/ofertas");
}

export async function deleteOffer(req, env) {
  if (!sameOrigin(req)) return forbid();
  const id = Number((await req.formData()).get("id"));
  if (id) await env.DB.prepare("DELETE FROM offers WHERE id=?").bind(id).run();
  return back("/ofertas");
}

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
