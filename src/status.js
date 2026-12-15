// Página provisória da Fase 1: mostra se a coleta está funcionando e cadastra ofertas.
// O painel completo (abas Geral, Ofertas, Tráfego...) vem na Fase 2.
import { localDate } from "./util.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = (c) => (Number(c || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function sameOrigin(req) {
  const o = req.headers.get("origin");
  return !o || o === new URL(req.url).origin;
}

export async function statusPage(env) {
  const today = localDate();
  const [health, orders, attr, visits, bots, spend, offers, fx] = await env.DB.batch([
    env.DB.prepare("SELECT key, ok, detail, at FROM health ORDER BY key"),
    env.DB.prepare("SELECT status, COUNT(*) n, SUM(gross_cents) g FROM orders WHERE date(created_at,'-3 hours')=? AND is_test=0 GROUP BY status").bind(today),
    env.DB.prepare("SELECT attribution, COUNT(*) n FROM orders WHERE status='approved' AND created_at >= datetime('now','-7 days') GROUP BY attribution"),
    env.DB.prepare("SELECT COUNT(*) n FROM visits WHERE date(first_at,'-3 hours')=?").bind(today),
    env.DB.prepare("SELECT reason, n FROM bot_hits WHERE day=?").bind(today),
    env.DB.prepare("SELECT SUM(spend_cents) s, SUM(link_clicks) c, SUM(ic) ic FROM meta_insights WHERE date=?").bind(today),
    env.DB.prepare("SELECT * FROM offers ORDER BY id"),
    env.DB.prepare("SELECT rate, source, at FROM fx WHERE pair='USDBRL'"),
  ]);
  const row = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Letalfy — status</title><style>
:root{color-scheme:light dark;--b:#e5e5e5}body{font:17px/1.45 system-ui,sans-serif;margin:0;padding:16px;max-width:760px;margin-inline:auto}
h1{font-size:22px}h2{font-size:18px;margin-top:28px}table{width:100%;border-collapse:collapse}td{padding:8px 6px;border-bottom:1px solid var(--b);vertical-align:top}
.ok{color:#16a34a}.no{color:#dc2626}input,button{font:inherit;min-height:44px;padding:6px 10px;width:100%;box-sizing:border-box;margin:4px 0}
button{cursor:pointer}small{opacity:.7}.card{display:inline-block;min-width:140px;margin:4px 8px 4px 0}
@media (prefers-color-scheme:dark){:root{--b:#333}}</style></head><body>
<h1>Letalfy · coleta (Fase 1)</h1>
<p><small>Hoje (${esc(today)}). O painel completo vem na Fase 2.</small></p>
<div>
<span class="card">Gasto Meta<br><b>${brl(spend.results[0]?.s)}</b></span>
<span class="card">Visitas novas<br><b>${visits.results[0]?.n || 0}</b></span>
<span class="card">Cliques no link<br><b>${spend.results[0]?.c || 0}</b></span>
<span class="card">Checkouts (Meta)<br><b>${spend.results[0]?.ic || 0}</b></span>
</div>
<h2>Pedidos de hoje</h2><table>${orders.results.map((o) => row([esc(o.status), o.n, brl(o.g)])).join("") || row(["nenhum ainda"])}</table>
<h2>Origem das vendas pagas (7 dias)</h2><table>${attr.results.map((a) => row([esc({ direct: "direto", inherited: "herdado (upsell)", visit: "recuperado pela visita", none: "sem origem" }[a.attribution] || a.attribution), a.n])).join("") || row(["nenhuma venda paga ainda"])}</table>
<h2>Fora da conta hoje (robôs)</h2><table>${bots.results.map((b) => row([esc(b.reason), b.n])).join("") || row(["nenhum"])}</table>
<h2>Conexões</h2><table>${health.results.map((h) => row([`<span class="${h.ok ? "ok" : "no"}">${h.ok ? "●" : "●"}</span> ${esc(h.key)}`, esc(h.detail), `<small>${esc(h.at?.slice(0, 16).replace("T", " "))} UTC</small>`])).join("") || row(["nada ainda"])}</table>
<p><small>Dólar: ${fx.results[0] ? `${Number(fx.results[0].rate).toFixed(4)} (${esc(fx.results[0].source)})` : "—"}</small></p>
<form method="post" action="/api/sync?dias=3"><button>Puxar Meta agora</button></form>
<h2>Ofertas</h2><table>${offers.results.map((f) => row([`<b>${esc(f.name)}</b><br><small>produto: ${esc(f.product_keywords)} · campanha: ${esc(f.campaign_keywords)} · principal: ${esc(f.main_keywords)}</small>`,
  `<form method="post" action="/ofertas/apagar"><input type="hidden" name="id" value="${f.id}"><button>Apagar</button></form>`])).join("") || row(["nenhuma oferta cadastrada"])}</table>
<form method="post" action="/ofertas">
<input name="name" placeholder="Nome (ex.: Cobre-leito)" required maxlength="80">
<input name="product_keywords" placeholder="Palavras do produto (ex.: cobre leito, kit-)" maxlength="300">
<input name="campaign_keywords" placeholder="Palavras da campanha (ex.: cobre, teste 1)" maxlength="300">
<input name="main_keywords" placeholder="Produto principal (ex.: kit-, kit2-)" maxlength="300">
<input name="product_cost_pct" type="number" step="0.1" min="0" max="100" placeholder="Custo do produto + frete (% do faturamento)">
<input name="tax_pct" type="number" step="0.1" min="0" max="100" placeholder="Imposto (%)">
<button>Salvar oferta</button></form>
</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export async function saveOffer(req, env) {
  if (!sameOrigin(req)) return new Response("Forbidden", { status: 403 });
  const f = await req.formData();
  const t = (k, n = 300) => String(f.get(k) || "").trim().slice(0, n);
  const pct = (k) => Math.min(100, Math.max(0, Number(f.get(k)) || 0));
  if (!t("name")) return new Response("Nome obrigatório", { status: 400 });
  await env.DB.prepare("INSERT INTO offers (name, product_keywords, campaign_keywords, main_keywords, product_cost_pct, tax_pct) VALUES (?,?,?,?,?,?)")
    .bind(t("name", 80), t("product_keywords"), t("campaign_keywords"), t("main_keywords"), pct("product_cost_pct"), pct("tax_pct")).run();
  return new Response(null, { status: 303, headers: { location: "/" } });
}

export async function deleteOffer(req, env) {
  if (!sameOrigin(req)) return new Response("Forbidden", { status: 403 });
  const id = Number((await req.formData()).get("id"));
  if (id) await env.DB.prepare("DELETE FROM offers WHERE id=?").bind(id).run();
  return new Response(null, { status: 303, headers: { location: "/" } });
}
