import { json, notFound, sha256Hex, safeEqual, parseCookies } from "./util.js";
import { handleOrderWebhook } from "./orders.js";
import { handleEvent } from "./events.js";
import { syncMeta, syncBreakdowns, syncFx, purge } from "./meta.js";
import { TRACKER_JS } from "./tracker.js";
import { saveExpense, deleteExpense, saveConfig, toggleTheme, sameOrigin, savePixel, deletePixel, createToken, deleteToken, saveProduct, editOffer, saveTaxes } from "./actions.js";
import { pixelScript } from "./pixels.js";
import * as P from "./pages.js";
import * as P2 from "./pages2.js";
import * as P3 from "./publico.js";

const PAGES = { "/": P.geral, "/vendas": P2.vendas, "/otimizar": P2.otimizar, "/publico": P3.publico, "/ofertas": P2.ofertasPage, "/trafego": P.trafego, "/criativos": P.criativos, "/financeiro": P.financeiro, "/tracking": P.tracking, "/testes": P.testes, "/config": P.config };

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
    if ((path === "/api/orders" || path === "/api-credentials/orders") && req.method === "POST") return handleOrderWebhook(req, env, ctx);
    const pm = path.match(/^\/p\/([a-f0-9]{16})\.js$/);
    if (pm && req.method === "GET") return pixelScript(env, pm[1]);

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
    if (req.method === "GET" && PAGES[path]) return PAGES[path](req, env, url);
    if (req.method === "POST") {
      if (path === "/produtos") return saveProduct(req, env);
      if (path === "/ofertas/editar") return editOffer(req, env);
      if (path === "/taxas") return saveTaxes(req, env);
      if (path === "/despesas") return saveExpense(req, env);
      if (path === "/despesas/apagar") return deleteExpense(req, env);
      if (path === "/config") return saveConfig(req, env);
      if (path === "/tema") return toggleTheme(req);
      if (path === "/pixels") return savePixel(req, env);
      if (path === "/pixels/apagar") return deletePixel(req, env);
      if (path === "/tokens") { const r = await createToken(req, env); return r instanceof Response ? r : P.config(req, env, new URL("/config?aba=api", url), r); }
      if (path === "/tokens/apagar") return deleteToken(req, env);
      if (path === "/sair") return new Response(null, { status: 303, headers: { location: "/entrar", "set-cookie": `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax` } });
      if (path === "/api/sync") {
        if (!sameOrigin(req)) return new Response("Forbidden", { status: 403 });
        await syncFx(env);
        const days = Math.min(90, Math.max(1, Number(url.searchParams.get("dias")) || 3));
        const r = await syncMeta(env, { days });
        if (url.searchParams.get("publico") === "1" || (req.headers.get("referer") || "").includes("/publico")) r.publico = await syncBreakdowns(env, { days: Math.min(days, 30) });
        const ref = req.headers.get("referer");
        if (ref && (req.headers.get("content-type") || "").includes("form")) {
          try { const u = new URL(ref); if (u.origin === url.origin) return new Response(null, { status: 303, headers: { location: u.pathname + u.search } }); } catch {}
        }
        return json(r);
      }
    }
    return notFound();
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await syncFx(env);
      await syncMeta(env);
      // Público: uma vez por hora (o cron roda a cada 15 min)
      if (new Date(event.scheduledTime).getUTCMinutes() < 15) await syncBreakdowns(env);
      await purge(env);
    })());
  },
};
