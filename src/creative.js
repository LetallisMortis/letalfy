// Peças do criativo a partir do nome do anúncio.
// Aceita "H3 | B1 | CTA2", "hook-dor_body-prova", "H-dor B-prova" e o padrão antigo "angulo_gancho_formato_versao".
const RX = {
  hook: [/^(?:hook|gancho)[-:]?(.+)$/i, /^h[-:]?(\d[\w-]*)$/i, /^h[-:](.+)$/i],
  body: [/^(?:body|corpo)[-:]?(.+)$/i, /^b[-:]?(\d[\w-]*)$/i, /^b[-:](.+)$/i],
  cta: [/^cta[-:]?(.+)$/i],
  angle: [/^(?:angulo|ângulo|ang)[-:](.+)$/i],
};
const LABEL = { hook: "H", body: "B", cta: "CTA" };

export function creativeParts(name) {
  const out = { hook: null, body: null, cta: null, angle: null };
  const toks = String(name || "").split(/[|\/,;\s]+|_(?=(?:hook|gancho|body|corpo|cta|h|b|ang)[-:\d])/i).filter(Boolean);
  for (const t of toks) {
    for (const k of Object.keys(RX)) {
      if (out[k]) continue;
      for (const rx of RX[k]) { const m = t.match(rx); if (m) { const v = m[1].replace(/^[-:]/, ""); out[k] = /^\d/.test(v) && LABEL[k] ? `${LABEL[k]}${v}` : v.toLowerCase(); break; } }
    }
  }
  if (!out.hook && !out.body) {
    const parts = String(name || "").toLowerCase().split(/[_\s-]+/).filter(Boolean);
    if (parts.length >= 3) { out.angle = out.angle || parts[0]; out.hook = parts[1]; }
  }
  return out;
}
