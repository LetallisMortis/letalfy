export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

export const notFound = () => new Response("Not found", { status: 404 });

export const nowIso = () => new Date().toISOString();

/** "YYYY-MM-DD" no fuso de Brasília (ou TZ_OFFSET_MIN). */
export function localDate(d = new Date(), offsetMin = -180) {
  return new Date(d.getTime() + offsetMin * 60000).toISOString().slice(0, 10);
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparação em tempo constante para chaves. */
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const cents = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
};

/** UTMs no padrão Utmify/Meta: "nome|id". Devolve o id (só dígitos) ou null. */
export function idFromUtm(v) {
  if (!v) return null;
  const m = String(v).match(/\|(\d{6,})\s*$/) || String(v).match(/^(\d{6,})$/);
  return m ? m[1] : null;
}

/** fbclid de dentro do fbc ("fb.1.<ts>.<fbclid>"). */
export function fbclidFromFbc(fbc) {
  if (!fbc) return null;
  const parts = String(fbc).split(".");
  return parts.length >= 4 ? parts.slice(3).join(".") : null;
}

export const clip = (v, n = 300) => (v == null ? null : String(v).slice(0, n));

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export async function setHealth(env, key, ok, detail = null) {
  await env.DB.prepare(
    "INSERT INTO health(key, ok, detail, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(key) DO UPDATE SET ok=?2, detail=?3, at=?4",
  ).bind(key, ok ? 1 : 0, clip(detail, 500), nowIso()).run();
}
