import { sha256Hex, nowIso, localDate, idFromUtm, fbclidFromFbc, clip, setHealth } from "./util.js";
import { getPixel, pixelBrowserEvent } from "./pixels.js";

const META_ASNS = new Set([32934, 63293, 54115]);
const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|headless|lighthouse|pagespeed|preview|inspectiontool|ahrefs|semrush|python-requests|curl\/|wget/i;
const CAPI_EVENTS = new Set(["PageView", "ViewContent", "InitiateCheckout", "AddToCart", "Lead"]);
const EVENT_NAME = /^[A-Za-z][A-Za-z0-9_]{1,39}$/;
const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };

async function countBot(env, reason) {
  await env.DB.prepare("INSERT INTO bot_hits(day, reason, n) VALUES (?, ?, 1) ON CONFLICT(day, reason) DO UPDATE SET n = n + 1")
    .bind(localDate(), reason).run();
}

function sourceOf(adId, referrer) {
  if (adId) return "ad";
  const r = (referrer || "").toLowerCase();
  if (r.includes("instagram")) return "instagram";
  if (r.includes("facebook") || r.includes("fb.")) return "facebook";
  return r ? "other" : "direct";
}

async function sendCapi(env, px, ev, user) {
  let tokens = {};
  try { tokens = JSON.parse(env.CAPI_TOKENS || "{}"); } catch { /* segredo mal formatado */ }
  const token = tokens[px];
  if (!token) return null;
  const user_data = {
    client_ip_address: user.ip || undefined,
    client_user_agent: user.ua || undefined,
    fbp: user.fbp || undefined,
    fbc: user.fbc || undefined,
    external_id: [await sha256Hex(user.vid)],
    country: user.country ? [await sha256Hex(user.country.toLowerCase())] : undefined,
    st: user.region ? [await sha256Hex(user.region.toLowerCase())] : undefined,
  };
  const body = {
    data: [{
      event_name: ev.name, event_time: Math.floor(Date.now() / 1000), event_id: ev.eventId,
      action_source: "website", event_source_url: ev.url, user_data,
      ...(ev.customData ? { custom_data: ev.customData } : {}),
    }],
  };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(px)}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const ok = res.ok;
    await setHealth(env, `capi:${px}:${user.host}`, ok, ok ? `${ev.name} ok` : `${res.status} ${(await res.text()).slice(0, 200)}`);
    return ok ? 1 : 0;
  } catch (e) {
    await setHealth(env, `capi:${px}:${user.host}`, false, String(e).slice(0, 200));
    return 0;
  }
}

/** POST /api/ev — evento da página (PageView, InitiateCheckout...). Sempre responde 204, inclusive para robôs. */
export async function handleEvent(req, env, ctx) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const done = () => new Response(null, { status: 204, headers: cors });
  let b;
  try { b = JSON.parse((await req.text()).slice(0, 20_000)); } catch { return done(); }
  const name = String(b.n || "");
  const vid = String(b.vid || "");
  if (!EVENT_NAME.test(name) || !/^[A-Za-z0-9_-]{8,64}$/.test(vid)) return done();

  let url;
  try { url = new URL(String(b.u || "")); } catch { return done(); }
  if (url.searchParams.get("preview") === "1") return done();

  const ua = req.headers.get("user-agent") || "";
  const cf = req.cf || {};
  if (META_ASNS.has(Number(cf.asn))) { ctx.waitUntil(countBot(env, "rede_meta")); return done(); }
  if (!ua || BOT_UA.test(ua)) { ctx.waitUntil(countBot(env, "robo")); return done(); }

  const p = url.searchParams;
  const utm = (k) => clip(p.get(k), 300);
  const fbclid = clip(p.get("fbclid"), 300) || fbclidFromFbc(b.fbc);
  const adId = idFromUtm(p.get("utm_content"));
  const now = nowIso();
  const existing = await env.DB.prepare("SELECT visitor_id, ad_id FROM visits WHERE visitor_id=?").bind(vid).first();

  // Rajada: muitas visitas novas no mesmo anúncio em menos de 1 minuto
  if (!existing && adId) {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE ad_id=? AND first_at >= ?")
      .bind(adId, new Date(Date.now() - 60_000).toISOString()).first();
    if ((r?.n || 0) >= 8) { ctx.waitUntil(countBot(env, "rajada")); return done(); }
  }

  const hasUtm = ["utm_source", "utm_campaign", "utm_content", "fbclid"].some((k) => p.get(k));
  const isPage = name === "PageView";
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO visits (visitor_id, first_at, last_at, host, landing, referrer, fbclid, fbp, fbc,
         utm_source, utm_medium, utm_campaign, utm_content, utm_term, campaign_id, adset_id, ad_id, country, region, pageviews)
       VALUES (?1,?2,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)
       ON CONFLICT(visitor_id) DO UPDATE SET last_at=?2,
         fbp=COALESCE(?7, fbp), fbc=COALESCE(?8, fbc), pageviews=pageviews+?19,
         fbclid=CASE WHEN ?20 THEN ?6 ELSE fbclid END,
         utm_source=CASE WHEN ?20 THEN ?9 ELSE utm_source END, utm_medium=CASE WHEN ?20 THEN ?10 ELSE utm_medium END,
         utm_campaign=CASE WHEN ?20 THEN ?11 ELSE utm_campaign END, utm_content=CASE WHEN ?20 THEN ?12 ELSE utm_content END,
         utm_term=CASE WHEN ?20 THEN ?13 ELSE utm_term END, campaign_id=CASE WHEN ?20 THEN ?14 ELSE campaign_id END,
         adset_id=CASE WHEN ?20 THEN ?15 ELSE adset_id END, ad_id=CASE WHEN ?20 THEN ?16 ELSE ad_id END`,
    ).bind(
      vid, now, url.host, clip(url.pathname, 200), clip(b.r, 300), fbclid, clip(b.fbp, 120), clip(b.fbc, 300),
      utm("utm_source"), utm("utm_medium"), utm("utm_campaign"), utm("utm_content"), utm("utm_term"),
      idFromUtm(p.get("utm_campaign")), idFromUtm(p.get("utm_medium")), adId,
      clip(cf.country, 2), clip(cf.regionCode, 10), isPage ? 1 : 0, hasUtm ? 1 : 0,
    ),
    env.DB.prepare("UPDATE visits SET ua=? WHERE visitor_id=?").bind(clip(ua, 400), vid),
    env.DB.prepare("INSERT INTO events (visitor_id, name, event_id, host, path, ad_id, source, at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(vid, name, clip(b.eid, 80), url.host, clip(url.pathname, 200), adId || existing?.ad_id || null, sourceOf(adId, b.r), now),
  ]);

  const user = {
    vid, ua, ip: req.headers.get("cf-connecting-ip"), fbp: clip(b.fbp, 120), fbc: clip(b.fbc, 300),
    country: cf.country, region: cf.regionCode, host: url.host,
  };
  const ev = {
    name, eventId: clip(b.eid, 80), url: url.toString(),
    customData: b.cd && typeof b.cd === "object" ? { value: Number(b.cd.value) || undefined, currency: b.cd.currency ? String(b.cd.currency).slice(0, 3) : undefined } : null,
  };
  const mark = (ok) => (ok !== null && b.eid
    ? env.DB.prepare("UPDATE events SET capi=? WHERE visitor_id=? AND event_id=?").bind(ok ? 1 : 0, vid, String(b.eid).slice(0, 80)).run()
    : null);
  if (b.pc && CAPI_EVENTS.has(name)) {
    // Pixel cadastrado no painel (/p/<id>.js): token guardado no banco
    ctx.waitUntil((async () => {
      const pixel = await getPixel(env, String(b.pc));
      if (pixel?.enabled && pixel.token_enc) await mark(await pixelBrowserEvent(env, pixel, ev, user));
    })());
  } else if (b.capi && b.px && CAPI_EVENTS.has(name) && /^\d{6,20}$/.test(String(b.px))) {
    ctx.waitUntil((async () => { await mark(await sendCapi(env, String(b.px), ev, user)); })());
  }
  return done();
}
