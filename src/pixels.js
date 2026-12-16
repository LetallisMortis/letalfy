// Pixels no estilo Utmify: o painel guarda ID + token da API de Conversões, gera o script da página
// e manda Purchase pelo servidor quando a venda chega pelo webhook.
import { sha256Hex, localDate, nowIso, clip } from "./util.js";
import { decrypt } from "./crypto.js";
import { TRACKER_JS } from "./tracker.js";

const G = "https://graph.facebook.com/v21.0";
const kw = (s) => String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const h = async (v) => (v ? sha256Hex(String(v).trim().toLowerCase()) : null);

export async function logPixel(env, pixel, event, ok, valueCents = 0, error = null) {
  await env.DB.prepare(
    `INSERT INTO pixel_log (day, pixel, event, ok, err, value_cents, last_error) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(day, pixel, event) DO UPDATE SET ok=ok+excluded.ok, err=err+excluded.err,
       value_cents=value_cents+excluded.value_cents, last_error=COALESCE(excluded.last_error, last_error)`,
  ).bind(localDate(), pixel, event, ok ? 1 : 0, ok ? 0 : 1, ok ? valueCents : 0, error ? String(error).slice(0, 300) : null).run();
}

/** Manda um evento para a API de Conversões do pixel cadastrado. Devolve {ok, error}. */
export async function capiSend(env, pixel, data) {
  if (env.META_MOCK === "1") return { ok: true };
  const token = await decrypt(env, pixel.token_enc);
  if (!token) return { ok: false, error: "token ausente ou ilegível (PANEL_KEY mudou?)" };
  try {
    const res = await fetch(`${G}/${encodeURIComponent(pixel.pixel_id)}/events`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: [data], access_token: token }),
    });
    if (res.ok) return { ok: true };
    const t = await res.json().catch(() => ({}));
    return { ok: false, error: `${res.status} ${t.error?.error_user_msg || t.error?.message || ""}`.trim() };
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 200) };
  }
}

export async function getPixel(env, id) {
  if (!/^[a-f0-9]{16}$/.test(String(id || ""))) return null;
  return env.DB.prepare("SELECT * FROM pixels WHERE id=?").bind(id).first();
}

/** GET /p/<id>.js — script da página com a configuração do pixel embutida (sem token). */
export async function pixelScript(env, id) {
  const p = await getPixel(env, id);
  const js = (body) => new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
  if (!p || !p.enabled) return js("/* Letalfy: pixel desativado */");
  const cfg = {
    id: p.id, px: p.pixel_id, pixel: !!p.browser_pixel, ic: p.ic_mode,
    texts: kw(p.ic_texts), ck: kw(p.checkout_urls).length ? kw(p.checkout_urls) : ["checkout"],
  };
  return js(`window.__lfcfg=${JSON.stringify(cfg)};\n${TRACKER_JS}`);
}

/** Evento da página (PageView, InitiateCheckout) repassado à API de Conversões do pixel cadastrado. */
export async function pixelBrowserEvent(env, pixel, ev, user) {
  const user_data = {
    client_user_agent: user.ua || undefined,
    client_ip_address: pixel.send_ip ? user.ip || undefined : undefined,
    fbp: user.fbp || undefined, fbc: user.fbc || undefined,
    external_id: [await sha256Hex(user.vid)],
    country: user.country ? [await h(user.country)] : undefined,
    st: user.region ? [await h(user.region)] : undefined,
  };
  const r = await capiSend(env, pixel, {
    event_name: ev.name, event_time: Math.floor(Date.now() / 1000), event_id: ev.eventId,
    action_source: "website", event_source_url: ev.url, user_data,
    ...(ev.customData ? { custom_data: ev.customData } : {}),
  });
  await logPixel(env, pixel.id, ev.name, r.ok, 0, r.error);
  return r.ok;
}

const phoneBr = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  if (!d) return null;
  return d.length <= 11 ? `55${d}` : d;
};

/**
 * Purchase pelo servidor quando a venda chega. Não manda para pedidos antigos (reenvio de histórico),
 * nem duas vezes o mesmo pedido no mesmo pixel.
 */
export async function firePurchase(env, o, saved, raw) {
  if (raw?.backfill || o.isTest) return;
  const when = o.status === "approved" ? (o.approvedAt || nowIso()) : o.createdAt;
  const age = Date.now() - Date.parse(when);
  if (!(age < 6 * 3600_000)) return;

  const { results: pixels } = await env.DB.prepare("SELECT * FROM pixels WHERE enabled=1 AND token_enc IS NOT NULL").all();
  if (!pixels.length) return;
  const prodText = o.items.map((i) => `${i.productId} ${i.name}`.toLowerCase()).join(" | ");
  const visit = o.visitorId ? await env.DB.prepare("SELECT host, landing, ua FROM visits WHERE visitor_id=?").bind(o.visitorId).first() : null;
  const ua = clip(raw?.customer?.userAgent || raw?.userAgent, 400) || visit?.ua || null;
  const ip = clip(raw?.customer?.ip, 60);
  const [first, ...rest] = String(o.name || raw?.customer?.name || "").trim().split(/\s+/);

  for (const p of pixels) {
    if (!(o.status === "approved" || (o.status === "pending" && p.purchase_mode === "approved_pending"))) continue;
    if (p.offer_id && p.offer_id !== saved.offerId) continue;
    if (kw(p.products).length && !kw(p.products).some((w) => prodText.includes(w))) continue;
    const claim = await env.DB.prepare("INSERT OR IGNORE INTO capi_sent (pixel, order_id, event, at) VALUES (?,?,?,?)")
      .bind(p.id, saved.id, "Purchase", nowIso()).run();
    if (!claim.meta.changes) continue;

    const valueCents = p.value_mode === "net" ? o.net : o.gross;
    const user_data = {
      em: o.email ? [await h(o.email)] : undefined,
      ph: phoneBr(raw?.customer?.phone) ? [await sha256Hex(phoneBr(raw.customer.phone))] : undefined,
      fn: first ? [await h(first)] : undefined,
      ln: rest.length ? [await h(rest[rest.length - 1])] : undefined,
      country: [await h("br")],
      external_id: o.visitorId ? [await sha256Hex(o.visitorId)] : undefined,
      fbc: o.fbc || undefined, fbp: o.fbp || undefined,
      client_ip_address: p.send_ip ? ip || undefined : undefined,
      client_user_agent: ua || undefined,
    };
    const r = await capiSend(env, p, {
      event_name: "Purchase",
      event_time: Math.floor(Date.parse(when) / 1000),
      event_id: clip(raw?.eventId, 100) || `purchase_${o.orderId}`,
      action_source: ua ? "website" : "system_generated",
      event_source_url: visit?.host ? `https://${visit.host}${visit.landing || "/"}` : undefined,
      user_data,
      custom_data: {
        currency: "BRL", value: Math.round(valueCents) / 100, order_id: String(o.orderId),
        content_type: "product", num_items: o.items.reduce((s, i) => s + i.qty, 0),
        content_ids: o.items.map((i) => String(i.productId || i.name)).slice(0, 20),
      },
    });
    if (!r.ok) await env.DB.prepare("DELETE FROM capi_sent WHERE pixel=? AND order_id=? AND event='Purchase'").bind(p.id, saved.id).run();
    await logPixel(env, p.id, "Purchase", r.ok, valueCents, r.error);
  }
}
