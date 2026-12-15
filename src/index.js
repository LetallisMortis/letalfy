import { json, notFound, sha256Hex, safeEqual, parseCookies } from "./util.js";
import { handleOrderWebhook } from "./orders.js";
import { handleEvent } from "./events.js";
import { syncMeta, syncFx, purge } from "./meta.js";
import { TRACKER_JS } from "./tracker.js";
import { statusPage, saveOffer, deleteOffer } from "./status.js";

const COOKIE = "lf_s";

async function isAuthed(req, env) {
  if (!env.PANEL_KEY) return false;
  const c = parseCookies(req)[COOKIE];
  return !!c && safeEqual(c, await sha256Hex(`painel:${env.PANEL_KEY}`));
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;

    // Público
    if (path === "/t.js") return new Response(TRACKER_JS, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=3600" } });
    if (path === "/api/ev") return req.method === "POST" || req.method === "OPTIONS" ? handleEvent(req, env, ctx) : notFound();
    if (path === "/api/orders" && req.method === "POST") return handleOrderWebhook(req, env);

    // Entrar: /entrar?k=CHAVE vira cookie de 1 ano
    if (path === "/entrar") {
      const k = url.searchParams.get("k") || "";
      if (!env.PANEL_KEY || !safeEqual(k, env.PANEL_KEY)) return notFound();
      const v = await sha256Hex(`painel:${env.PANEL_KEY}`);
      return new Response(null, { status: 302, headers: {
        location: "/", "set-cookie": `${COOKIE}=${v}; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax`,
      } });
    }

    // Daqui para baixo, só com o cookie. Sem ele: 404.
    if (!(await isAuthed(req, env))) return notFound();
    if (path === "/" && req.method === "GET") return statusPage(env);
    if (path === "/ofertas" && req.method === "POST") return saveOffer(req, env);
    if (path === "/ofertas/apagar" && req.method === "POST") return deleteOffer(req, env);
    if (path === "/api/sync" && req.method === "POST") {
      await syncFx(env);
      const days = Math.min(90, Math.max(1, Number(url.searchParams.get("dias")) || 3));
      return json(await syncMeta(env, { days }));
    }
    return notFound();
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await syncFx(env);
      await syncMeta(env);
      await purge(env);
    })());
  },
};
