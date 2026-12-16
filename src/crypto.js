// Criptografia dos tokens guardados no banco (AES-GCM com chave derivada do segredo PANEL_KEY).
const enc = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(env) {
  if (!env.PANEL_KEY) throw new Error("PANEL_KEY ausente");
  const base = await crypto.subtle.importKey("raw", enc.encode(env.PANEL_KEY), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("letalfy"), info: enc.encode("tokens-v1") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

export async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), enc.encode(text)));
  const out = new Uint8Array(iv.length + ct.length); out.set(iv); out.set(ct, iv.length);
  return "v1:" + b64(out);
}

export async function decrypt(env, value) {
  if (!value || !value.startsWith("v1:")) return null;
  try {
    const raw = unb64(value.slice(3));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await key(env), raw.slice(12));
    return new TextDecoder().decode(pt);
  } catch { return null; }
}

export const randomHex = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
