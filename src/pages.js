import { funnelChart, donut, ring, esc, brl, num, pct, mult, page, topbar, delta, spark, kpi, badge, dailyChart, hoursChart, icon } from "./ui.js";
import { parsePeriod, offerCampaigns, offerFilters, summary, daily, breakdowns, adRows, entities, fatigue, breakevens, verdict, lastChanges, conversions } from "./data.js";
import { suggestions } from "./insights.js";
import { creativeParts } from "./creative.js";

export async function base(env, url) {
  const period = parsePeriod(url);
  const { results: offers } = await env.DB.prepare("SELECT * FROM offers ORDER BY name").all();
  const oid = Number(url.searchParams.get("o")) || null;
  const campMap = await offerCampaigns(env, offers);
  const f = offerFilters(oid, campMap);
  return { period, offers, oid, campMap, f };
}

/** Oferta de cada campanha e lucro de uma linha ("net" já vem descontado de taxa, custo e imposto). */
export function offerTools(offers, campMap) {
  const byId = new Map(offers.map((o) => [o.id, o]));
  const of = (cid) => { for (const [id, set] of campMap) if (set.has(cid)) return byId.get(id) || null; return null; };
  const profit = (t) => (t.net || 0) - (t.spend || 0);
  return { of, profit };
}

export const ROLE = { main: ["Principal", "ok"], bump: ["Order bump", "good"], upsell: ["Upsell", "warn"], gift: ["Brinde", ""] };
export const roleTag = (r) => `<span class="rtag r-${ROLE[r] ? r : "gift"}">${(ROLE[r] || ["?"])[0]}</span>`;
export const fmtDT = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const METHOD = { pix: "Pix", card: "Cartão", boleto: "Boleto", other: "Outros" };
export const STATUS = { approved: ["Pago", "good"], pending: ["Pendente", "warn"], refused: ["Recusado", "bad"], refunded: ["Reembolsado", "bad"], chargeback: ["Chargeback", "bad"] };
export const ATTR = { direct: "Direto pelo anúncio", inherited: "Herdado (upsell)", visit: "Recuperado pela visita", none: "Sem origem" };

// ---------------- Geral ----------------
/** Sugestões do período (usadas na Geral e na Otimizar). */
export async function buildSuggestions(env, period, f, offers, campMap, cur) {
  const T = offerTools(offers, campMap);
  const [conv, ads, ents, bes, tired, buyers] = await Promise.all([
    conversions(env, period, f), adRows(env, period, f), entities(env), breakevens(env, offers), fatigue(env, period.today),
    env.DB.prepare(`SELECT offer_id, COUNT(*) n FROM orders WHERE status='approved' AND is_test=0 AND kind='main' AND date(created_at,'-3 hours') BETWEEN ? AND ? GROUP BY offer_id`).bind(period.from, period.to).all(),
  ]);
  const offs = offers.map((o) => ({ ...o, _buyers: buyers.results.find((b) => b.offer_id === o.id)?.n || 0 }));
  return { conv, list: suggestions({ cur, conv, ads, tired, bes, offerOf: T.of, offers: offs, ents }) };
}

export function suggestionCard(s) {
  const tone = { bad: "bad", warn: "warn", good: "good" }[s.tone];
  return `<a class="sug ${tone}" data-nav href="${s.link}"><span class="tag">${esc(s.area)}</span><b>${esc(s.title)}</b><span class="why">${esc(s.why)}</span><span class="todo">${esc(s.todo)}</span></a>`;
}

export function convCard(conv) {
  const g = (m) => conv.gateway.find((x) => x.method === m);
  const row = (label, v, sub) => `<div class="cv"><span class="mut">${label}</span><b>${v == null ? "—" : pct(v, 1)}</b><small class="mut">${sub}</small></div>`;
  const pix = g("pix"), card = g("card");
  return `<div class="card"><h3>Conversões</h3><div class="cvgrid">
    ${row("Pix pago", pix?.rate ?? null, pix ? `${num(pix.ok)} de ${num(pix.n)} gerados` : "sem Pix")}
    ${row("Cartão aprovado", card?.rate ?? null, card ? `${num(card.ok)} de ${num(card.n)}` : "sem cartão")}
    ${row("Levam order bump", conv.bumpRate, `${num(Math.round((conv.bumpRate || 0) * conv.buyers))} de ${num(conv.buyers)} compras`)}
    ${row("Aceitam upsell", conv.upsellRate, `${num(conv.upsells)} upsell(s) vendido(s)`)}
  </div></div>`;
}

export async function geral(req, env, url) {
  const { period, offers, f, campMap } = await base(env, url);
  const prev = { from: period.prevFrom, to: period.prevTo };
  const [cur, old, days, br, recent, pix] = await Promise.all([
    summary(env, period, f), summary(env, prev, f), daily(env, period, f), breakdowns(env, period, f),
    env.DB.prepare(`SELECT o.id, o.status, o.method, o.gross_cents, o.created_at, o.kind, o.attribution, o.utm_campaign,
        (SELECT group_concat(i.role || '|' || i.name, '§') FROM order_items i WHERE i.order_id=o.id AND i.price_cents>0) items
      FROM orders o WHERE o.is_test=0 AND ${f.orders.replace(/offer_id/g, "o.offer_id")} ORDER BY o.created_at DESC LIMIT 8`).all(),
    env.DB.prepare(`SELECT id, name, phone, gross_cents, created_at FROM orders WHERE status='pending' AND phone IS NOT NULL AND is_test=0 AND ${f.orders}
      AND created_at >= ? ORDER BY created_at DESC LIMIT 50`).bind(new Date(Date.now() - 7 * 86400000).toISOString()).all(),
  ]);
  const { conv, list } = await buildSuggestions(env, period, f, offers, campMap, cur);
  const sp = (k) => spark(days.map((d) => d[k]));

  let head;
  if (!cur.spend && !cur.sales && !cur.created) head = `<div class="copilot"><span class="dot"></span><div><b>O que fazer agora</b>Ainda sem gasto nem vendas neste período. Assim que o Meta e os checkouts mandarem dados, as sugestões aparecem aqui.</div></div>`;
  else if (cur.profit < 0 && !list.some((x) => x.tone === "bad")) head = `<div class="copilot bad"><span class="dot"></span><div><b>O que fazer agora</b>Período no prejuízo (${brl(cur.profit)}). Não é hora de escalar: veja as sugestões abaixo.</div></div>`;
  else head = "";
  const sugs = list.length ? `<div class="sugs sec">${list.slice(0, 3).map(suggestionCard).join("")}${list.length > 3 ? `<a class="sug more" data-nav data-keep href="/otimizar">Ver todas as ${list.length} sugestões →</a>` : ""}</div>` : "";

  const [extra, place] = await Promise.all([
    env.DB.prepare(`SELECT COALESCE(SUM(CASE WHEN status='refunded' THEN gross_cents END),0) refv, SUM(status='refunded') refn, SUM(status='chargeback') cbn,
        SUM(status IN ('approved','refunded','chargeback') AND kind='main') base
      FROM orders WHERE is_test=0 AND ${f.orders} AND date(created_at,'-3 hours') BETWEEN ? AND ?`).bind(period.from, period.to).first(),
    env.DB.prepare(`SELECT k1 plat, k2 pos, SUM(purchases) pur, SUM(spend_cents) spend FROM meta_breakdowns WHERE kind='placement' AND ${f.spend} AND date BETWEEN ? AND ? GROUP BY k1, k2 HAVING pur > 0 ORDER BY pur DESC LIMIT 6`).bind(period.from, period.to).all(),
  ]);
  const liquid = cur.gross - cur.fee;
  const kpis = `<div class="grid g4">
    ${kpi("ROAS", mult(cur.roas), { d: delta(cur.roas, old.roas), hint: "Faturamento ÷ gasto com anúncios" })}
    ${kpi("Faturamento bruto", brl(cur.gross), { d: delta(cur.gross, old.gross), sp: sp("gross") })}
    ${kpi("Faturamento líquido", brl(liquid), { d: delta(liquid, old.gross - old.fee), hint: "Bruto menos a taxa do gateway" })}
    ${kpi("Vendas pendentes", `${brl(cur.pendingValue)} <small class="mut" style="font-size:13px">${num(cur.pending)}</small>`, { d: delta(cur.pending, old.pending, { invert: true }) })}
    ${kpi("Lucro", `<span class="${cur.profit < 0 ? "negv" : "pos"}">${brl(cur.profit)}</span>`, { d: delta(cur.profit, old.profit), sp: spark(days.map((d) => d.profit), cur.profit < 0 ? "var(--bad)" : "var(--acc)"), hint: "Faturamento − taxas − custo dos produtos − impostos − anúncios" })}
    ${kpi("ROI", mult(cur.roi), { d: delta(cur.roi, old.roi), hint: "Lucro ÷ gasto com anúncios" })}
    ${kpi("Gastos com anúncios", brl(cur.spend), { d: delta(cur.spend, old.spend, { invert: true }), sp: spark(days.map((d) => d.spend), "#f59e0b") })}
    ${kpi("CPA", brl(cur.cpa), { d: delta(cur.cpa, old.cpa, { invert: true }), hint: "Gasto ÷ vendas principais (bump e upsell não contam como venda nova)" })}
    ${kpi("Vendas aprovadas", num(cur.mainSales), { d: delta(cur.mainSales, old.mainSales), sp: sp("sales") })}
    ${kpi("Ticket médio", brl(cur.ticket), { d: delta(cur.ticket, old.ticket), hint: "Faturamento ÷ vendas principais (inclui bump e upsell)" })}
    ${kpi("Margem", cur.gross ? pct(cur.profit / cur.gross) : "—", { hint: "Lucro ÷ faturamento" })}
    ${kpi("Checkout → venda", pct(cur.checkoutRate), { d: delta(cur.checkoutRate, old.checkoutRate), hint: "Vendas principais ÷ checkouts iniciados (Meta)" })}
  </div>`;

  const funnel = `<div class="card sec"><h3>Funil de conversão (Meta Ads)</h3>${funnelChart([["Cliques", cur.clicks], ["Visitas na página", cur.lpv], ["Checkouts iniciados", cur.ic], ["Vendas iniciadas", cur.created], ["Vendas aprovadas", cur.mainSales]])}</div>`;

  const mcolor = { pix: "#22c55e", card: "#1f6bff", boleto: "#f59e0b" };
  const paid = br.methods.filter((m) => m.ok);
  const payDonut = `<div class="card"><h3>Vendas por pagamento</h3>${donut(["pix", "card", "boleto", "other"].map((k) => {
    const rows = k === "other" ? paid.filter((m) => !mcolor[m.method]) : paid.filter((m) => m.method === k);
    return { l: k === "other" ? "Outros" : METHOD[k] || k, v: rows.reduce((a, m) => a + (m.ok || 0), 0), c: mcolor[k] || "#8b5cf6" };
  }), num(paid.reduce((a, m) => a + (m.ok || 0), 0)))}</div>`;
  const appr = `<div class="card"><h3>Taxa de aprovação</h3><div class="appr">${[["card", "Cartão"], ["pix", "Pix"], ["boleto", "Boleto"]].map(([k, l]) => {
    const g = conv.gateway.find((x) => x.method === k); return `<div class="it"><span>${l}</span><span class="rv">${g ? `${pct(g.rate, 0)} <small class="mut">${num(g.ok)}/${num(g.n)}</small>` : "N/A"}${ring(g?.rate ?? null, mcolor[k])}</span></div>`; }).join("")}</div></div>`;
  const prods = `<div class="card"><h3>Vendas por produto</h3><div class="list">${br.products.slice(0, 6).map((p) => `<div class="it"><span>${esc(p.name)} ${roleTag(p.role)} <span class="mut">· ${num(p.n)}</span></span><b>${brl(p.v)}</b></div>`).join("") || `<div class="empty">Nenhuma venda por aqui.</div>`}</div></div>`;

  const PLC = { "instagram:instagram_reels": "Instagram Reels", "instagram:feed": "Instagram Feed", "instagram:instagram_stories": "Instagram Stories", "facebook:feed": "Facebook Feed", "facebook:facebook_reels": "Facebook Reels", "facebook:facebook_stories": "Facebook Stories", "facebook:marketplace": "Marketplace", "facebook:video_feeds": "Facebook Vídeos", "instagram:instagram_explore": "Instagram Explorar" };
  const pmax = Math.max(1, ...place.results.map((r) => r.pur));
  const placeCard = `<div class="card"><h3>Vendas por posicionamento <a data-nav data-keep href="/publico" class="mut" style="font-size:12.5px">ver público →</a></h3>${place.results.length ? place.results.map((r) => `<div class="hbar"><span>${esc(PLC[`${r.plat}:${r.pos}`] || `${r.plat} · ${String(r.pos).replace(/_/g, " ")}`)}</span><b>${num(r.pur)} <small class="mut">· CPA ${brl(r.spend / r.pur)}</small></b><div class="t"><i style="width:${(r.pur / pmax) * 100}%"></i></div></div>`).join("")
    : `<div class="empty">Nenhuma venda por aqui. Vem das compras que o Meta registrou.</div>`}</div>`;
  const base0 = extra?.base || 0;
  const minis = `<div class="mini">
    ${kpi("Imposto total", brl(cur.tax))}${kpi("Taxas", brl(cur.fee))}
    ${kpi("Custo dos produtos", brl(cur.product))}${kpi("Reembolsos", base0 ? pct((extra.refn || 0) / base0) : "0,0%")}
    ${kpi("Vendas reembolsadas", brl(extra?.refv || 0))}${kpi("Chargeback", base0 ? pct((extra.cbn || 0) / base0) : "0,0%")}</div>`;

  const mixTot = Object.values(conv.mix).reduce((a, b) => a + b, 0) || 1;
  const mix = `<div class="card"><h3>Faturamento por tipo de produto</h3><div class="stack">${["main", "bump", "upsell"].map((r) => `<i class="r-${r}" style="width:${((conv.mix[r] || 0) / mixTot) * 100}%"></i>`).join("")}</div>
    <div class="legend" style="margin-top:10px">${["main", "bump", "upsell"].map((r) => `<span><i class="r-${r}"></i>${ROLE[r][0]} ${brl(conv.mix[r] || 0)}</span>`).join("")}</div></div>`;

  const itemsChips = (s) => String(s || "").split("§").filter(Boolean).map((x) => { const [r, n] = x.split("|"); return `<span class="pchip r-${r}">${esc(n)}</span>`; }).join("");
  const last = `<div class="card"><h3>Últimas vendas <a data-nav data-keep href="/vendas" class="mut" style="font-size:12.5px">ver todas →</a></h3><div class="list">${recent.results.length ? recent.results.map((o) => `<div class="it"><div style="min-width:0"><div class="pchips">${itemsChips(o.items) || "<b>Pedido</b>"}</div><small class="mut">${fmtDT(o.created_at)} · ${METHOD[o.method] || ""} · ${esc(o.utm_campaign ? String(o.utm_campaign).split("|")[0] : ATTR[o.attribution] || "—")}</small></div><div style="text-align:right;flex:none"><b>${brl(o.gross_cents)}</b><br>${badge(...(STATUS[o.status] || [o.status]))}</div></div>`).join("") : `<div class="empty">Nenhuma venda ainda.</div>`}</div></div>`;

  const wa = (p, n, v) => `https://wa.me/55${String(p).replace(/^55/, "")}?text=${encodeURIComponent(`Oi ${String(n || "").split(" ")[0]}! Vi que você gerou um Pix de ${brl(v)} e ainda não finalizou. Posso te ajudar?`)}`;
  const recover = `<div class="card"><h3>Recuperar Pix (7 dias) ${badge(`${pix.results.length}`, "warn")}</h3><div class="list">${pix.results.length ? pix.results.slice(0, 8).map((o) => `<div class="it"><div><b>${esc(o.name || "Cliente")}</b><br><small class="mut">${fmtDT(o.created_at)} · ${brl(o.gross_cents)}</small></div><a class="btn sm" target="_blank" rel="noopener" href="${wa(o.phone, o.name, o.gross_cents)}">WhatsApp</a></div>`).join("") : `<div class="empty">Nenhum Pix pendente para recuperar.</div>`}${pix.results.length > 8 ? `<p class="mut" style="font-size:13px;margin:8px 0 0">+ ${pix.results.length - 8} mais antigos</p>` : ""}</div></div>`;

  const body = `${topbar(url, "Geral", period, offers)}
  ${head}${kpis}${sugs}
  ${funnel}
  <div class="card sec"><h3>Faturamento × investimento × lucro por dia</h3>${dailyChart(days)}</div>
  <div class="card sec"><h3>Vendas por horário</h3>${hoursChart(br.hours)}</div>
  <div class="grid g3 sec">${payDonut}${prods}${appr}</div>
  <div class="grid g2 sec">${placeCard}${minis}</div>
  <div class="grid g2 sec">${convCard(conv)}${mix}</div>
  <div class="grid g2 sec">${last}${recover}</div>`;
  return page(req, { title: "Geral", active: "geral", body, url });
}

// ---------------- Tráfego (igual à Utmify: Contas / Campanhas / Conjuntos / Anúncios) ----------------
const LEVELS = [["contas", "Contas"], ["campanhas", "Campanhas"], ["conjuntos", "Conjuntos"], ["anuncios", "Anúncios"]];
const utmName = (v) => (v ? String(v).split("|")[0].replace(/\+/g, " ").trim() : null);
const div = (a, b) => (b ? a / b : null);

// Colunas na ordem da Utmify. d = aparece por padrão
const COLS = [
  ["orc", "Orçamento", 1], ["upd", "Últ. atualização", 1], ["vendas", "Vendas", 1], ["pend", "Vendas pendentes", 1], ["cpa", "CPA", 1],
  ["roi", "ROI", 1], ["lucro", "Lucro", 1], ["ic", "IC", 1], ["cpc", "CPC", 1], ["gasto", "Gastos", 1], ["fat", "Faturamento", 1],
  ["cpp", "CPP (custo por venda pendente)", 1], ["cpi", "CPI (custo por IC)", 1], ["cpt", "CPT (custo por vendas totais)", 1], ["roas", "ROAS", 1],
  ["margem", "Margem", 1], ["ctr", "CTR", 1], ["cpm", "CPM", 1], ["imp", "Impressões", 1], ["cliques", "Cliques", 1], ["vis", "Vis. de pág.", 1],
  ["icr", "ICR (IC ÷ vis. de pág.)", 1], ["con", "CON (vis. de pág. ÷ cliques)", 0], ["conv", "Conversão (vendas ÷ vis. de pág.)", 0],
  ["fatpend", "Faturamento pendente", 0], ["recus", "Vendas recusadas", 0], ["cpv", "CPV (custo por vis. de pág.)", 0], ["veredito", "Veredito", 0],
  ["conta", "Conta de anúncio", 0], ["id", "ID", 0],
];

export async function trafego(req, env, url) {
  const { period, offers, f, oid, campMap } = await base(env, url);
  const sp = url.searchParams;
  const nivel = LEVELS.some(([k]) => k === sp.get("nivel")) ? sp.get("nivel") : "campanhas";
  const qName = (sp.get("q") || "").trim().toLowerCase();
  const st = sp.get("status") || "";
  const conta = (sp.get("conta") || "").replace(/\D/g, "");
  const produto = (sp.get("produto") || "").slice(0, 200);
  const pai = (sp.get("pai") || "").replace(/\D/g, "");
  const ff = { ...f };
  if (conta) { ff.spend += ` AND account_id='${conta}'`; ff.orders += ` AND campaign_id IN (SELECT id FROM meta_entities WHERE account_id='${conta}')`; }
  if (produto) ff.orders += ` AND id IN (SELECT order_id FROM order_items WHERE name='${produto.replace(/'/g, "''")}')`;

  const [ads, ents, bes, tired, changes, accRows, prodRows, untracked, sync] = await Promise.all([
    adRows(env, period, ff), entities(env), breakevens(env, offers), fatigue(env, period.today), lastChanges(env),
    env.DB.prepare("SELECT value FROM settings WHERE key='meta_seen'").first(),
    env.DB.prepare("SELECT DISTINCT i.name FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.price_cents>0 AND o.created_at >= datetime('now','-90 days') ORDER BY i.name LIMIT 200").all(),
    env.DB.prepare(`SELECT COUNT(*) n FROM orders WHERE status='approved' AND is_test=0 AND ad_id IS NULL AND ${ff.orders} AND date(created_at,'-3 hours') BETWEEN ? AND ?`).bind(period.from, period.to).first(),
    env.DB.prepare("SELECT at, ok FROM health WHERE key='meta_sync'").first(),
  ]);
  let accounts = []; try { accounts = JSON.parse(accRows?.value || "[]"); } catch {}
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const T = offerTools(offers, campMap);

  // Agrupa os anúncios no nível escolhido
  const keyOf = { contas: (a) => a.account_id || "sem", campanhas: (a) => a.campaign_id || "?", conjuntos: (a) => a.adset_id || "?", anuncios: (a) => a.ad_id };
  const parentOf = { campanhas: (a) => a.account_id, conjuntos: (a) => a.campaign_id, anuncios: (a) => a.adset_id };
  const groups = new Map();
  for (const a of ads) {
    if (pai && parentOf[nivel] && String(parentOf[nivel](a) || "") !== pai) continue;
    const k = keyOf[nivel](a);
    if (!groups.has(k)) groups.set(k, { id: k, n: 0, campaign_id: a.campaign_id, account_id: a.account_id, thumb: a.thumb, profit: 0,
      utm: nivel === "campanhas" ? a.u_c : nivel === "conjuntos" ? a.u_s : nivel === "anuncios" ? a.u_a : null });
    const g = groups.get(k); g.n++; g.thumb ||= a.thumb;
    g.utm ||= nivel === "campanhas" ? a.u_c : nivel === "conjuntos" ? a.u_s : nivel === "anuncios" ? a.u_a : null;
    for (const x of ["spend", "imp", "clicks", "lpv", "ic", "sales", "allsales", "pend", "refused", "gross", "net", "pendv"]) g[x] = (g[x] || 0) + (a[x] || 0);
    g.profit += T.profit(a, T.of(a.campaign_id));
    g.tired ||= tired.has(a.ad_id);
  }
  const nameOf = (g) => nivel === "contas" ? (g.id === "sem" ? "Sem conta (só pelas UTMs)" : accName.get(g.id) || `Conta ${g.id}`)
    : ents.get(g.id)?.name || utmName(g.utm) || (g.id === "?" ? "Sem identificação" : g.id);
  const statusOf = (g) => nivel === "contas" ? null : ents.get(g.id)?.status || null;
  let rows = [...groups.values()].map((g) => ({ ...g, name: nameOf(g), status: statusOf(g), budget: ents.get(g.id)?.budget ?? null }));
  if (qName) rows = rows.filter((r) => r.name.toLowerCase().includes(qName));
  if (st === "ativos") rows = rows.filter((r) => r.status === "ACTIVE");
  if (st === "pausados") rows = rows.filter((r) => r.status && r.status !== "ACTIVE");
  rows.sort((a, b) => b.spend - a.spend || b.gross - a.gross);

  const pct1 = (x) => (x == null ? "—" : pct(x, 2));
  const upd = (id) => {
    const c = changes.get(id); if (!c) return "—";
    const when = new Date(c.at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    if (c.pb != null && c.b != null && c.pb !== c.b) { const d = (c.b - c.pb) / c.pb; return `<span class="${d > 0 ? "pos" : "negv"}">Orçamento ${d > 0 ? "+" : ""}${(d * 100).toFixed(0)}%</span><br><small class="mut">${brl(c.pb, false)}→${brl(c.b, false)} · ${when}</small>`; }
    if (c.ps && c.ps !== c.status) return `${c.status === "ACTIVE" ? "Ativado" : "Pausado"}<br><small class="mut">${when}</small>`;
    return "—";
  };
  const cell = (r, isTotal = false) => {
    const o = T.of(r.campaign_id);
    const [vt, vc] = verdict({ ...r, profit: r.profit }, o ? bes.get(o.id) : null);
    const v = {
      orc: r.budget != null ? `${brl(r.budget)}<br><small class="mut">Diário</small>` : "—", upd: isTotal ? "—" : upd(r.id),
      vendas: `<b>${num(r.allsales)}</b>`, pend: num(r.pend), cpa: r.allsales ? brl(r.spend / r.allsales) : "—",
      roi: mult(div(r.profit, r.spend)), lucro: `<b class="${r.profit >= 0 ? "pos" : "negv"}">${brl(r.profit)}</b>`, ic: num(r.ic),
      cpc: r.clicks ? brl(r.spend / r.clicks) : "—", gasto: brl(r.spend), fat: brl(r.gross), cpp: r.pend ? brl(r.spend / r.pend) : "—",
      cpi: r.ic ? brl(r.spend / r.ic) : "—", cpt: r.allsales + r.pend ? brl(r.spend / (r.allsales + r.pend)) : "—", roas: mult(div(r.gross, r.spend)),
      margem: pct1(div(r.profit, r.gross)), ctr: pct1(div(r.clicks, r.imp)), cpm: r.imp ? brl((r.spend / r.imp) * 1000) : "—",
      imp: num(r.imp), cliques: num(r.clicks), vis: num(r.lpv), icr: pct1(div(r.ic, r.lpv)), con: pct1(div(r.lpv, r.clicks)),
      conv: pct1(div(r.allsales, r.lpv)), fatpend: brl(r.pendv), recus: num(r.refused), cpv: r.lpv ? brl(r.spend / r.lpv) : "—",
      veredito: isTotal ? "—" : badge(vt, vc), conta: isTotal ? "—" : esc(accName.get(r.account_id) || r.account_id || "—"), id: isTotal ? "—" : `<small>${esc(r.id)}</small>`,
    };
    const raw = { vendas: r.allsales, pend: r.pend, cpa: r.allsales ? r.spend / r.allsales : 1e15, roi: div(r.profit, r.spend) ?? -1e9, lucro: r.profit, ic: r.ic,
      gasto: r.spend, fat: r.gross, roas: div(r.gross, r.spend) ?? -1, imp: r.imp, cliques: r.clicks, vis: r.lpv, orc: r.budget ?? -1, ctr: div(r.clicks, r.imp) ?? -1 };
    return COLS.map(([k]) => `<td data-c="${k}"${raw[k] != null ? ` data-v="${raw[k]}"` : ""}>${v[k]}</td>`).join("");
  };
  const next = { contas: "campanhas", campanhas: "conjuntos", conjuntos: "anuncios" }[nivel];
  const keep = (extra) => { const u = new URLSearchParams(sp); for (const [k, v] of Object.entries(extra)) { if (v) u.set(k, v); else u.delete(k); } return `/trafego?${u}`; };
  const nameCell = (r) => {
    const tg = r.status ? `<span class="tog ${r.status === "ACTIVE" ? "on" : ""}" title="${esc(r.status)}"></span>` : "";
    const nm = next && r.id !== "?" && r.id !== "sem" ? `<a data-nav href="${keep({ nivel: next, pai: r.id, q: "" })}">${esc(r.name)}</a>` : esc(r.name);
    return `<td class="nm"><div class="name">${nivel === "anuncios" && r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : ""}${tg}<div>${nm}${r.tired ? " " + badge("cansando", "warn") : ""}</div></div></td>`;
  };
  const total = rows.reduce((t, r) => { for (const x of ["spend", "imp", "clicks", "lpv", "ic", "sales", "allsales", "pend", "refused", "gross", "net", "pendv", "profit"]) t[x] += r[x] || 0; t.budget += r.budget || 0; return t; },
    { spend: 0, imp: 0, clicks: 0, lpv: 0, ic: 0, sales: 0, allsales: 0, pend: 0, refused: 0, gross: 0, net: 0, pendv: 0, profit: 0, budget: 0 });
  if (!rows.some((r) => r.budget != null)) total.budget = null;
  const label = { contas: "conta", campanhas: "campanha", conjuntos: "conjunto", anuncios: "anúncio" }[nivel];

  const sel = (name, opts, cur) => `<select class="sel" name="${name}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const hidden = ["nivel", "p", "de", "ate", "o", "pai"].map((k) => sp.get(k) ? `<input type="hidden" name="${k}" value="${esc(sp.get(k))}">` : "").join("");
  const filters = `<form data-auto action="/trafego" class="filters">${hidden}
    <label>Nome<input class="sel" name="q" value="${esc(sp.get("q") || "")}" placeholder="Filtrar por nome"></label>
    <label>Status${sel("status", [["", "Qualquer"], ["ativos", "Ativos"], ["pausados", "Pausados"]], st)}</label>
    <label>Conta de anúncio${sel("conta", [["", "Qualquer"], ...accounts.map((a) => [a.id, a.name])], conta)}</label>
    <label>Produto${sel("produto", [["", "Qualquer"], ...prodRows.results.map((r) => [r.name, r.name])], produto)}</label></form>`;
  const syncAt = sync?.at ? Math.round((Date.now() - Date.parse(sync.at)) / 60000) : null;
  const parentName = pai ? (ents.get(pai)?.name || accName.get(pai) || utmName(ads.find((a) => [a.campaign_id, a.adset_id, a.account_id].includes(pai))?.[nivel === "conjuntos" ? "u_c" : "u_s"]) || pai) : null;

  const body = `${topbar(url, "Tráfego", period, offers)}
  <div class="tabs3">${LEVELS.map(([k, l]) => `<a data-nav class="${nivel === k ? "on" : ""}" href="${keep({ nivel: k, pai: k === nivel ? pai : "" })}">${l}</a>`).join("")}</div>
  <div class="gridbar"><button class="btn ghost sm" type="button" data-cols title="Escolher colunas">${icon("config", 16)} Colunas</button>
    ${untracked?.n ? badge(`${untracked.n} venda(s) sem origem`, "warn") : badge("Todas as vendas trackeadas", "good")}
    ${tired.size ? badge(`${tired.size} anúncio(s) cansando`, "warn") : ""}
    ${parentName ? `<span class="badge">Dentro de: ${esc(parentName)} <a data-nav href="${keep({ pai: "" })}" style="margin-left:6px">✕</a></span>` : ""}
    <span class="mut" style="margin-left:auto;font-size:13px">${syncAt == null ? "Meta ainda não puxado" : syncAt < 2 ? "Atualizado agora mesmo" : `Atualizado há ${syncAt} min`}</span></div>
  ${filters}
  <div class="scroll"><table class="tbl lf-grid"><thead><tr><th class="nm" data-sort="name">${label[0].toUpperCase() + label.slice(1)}</th>${COLS.map(([k, l]) => `<th data-c="${k}" data-sort="${k}">${l.split(" (")[0]}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${nameCell(r)}${cell(r)}</tr>`).join("") || `<tr><td class="nm empty" colspan="${COLS.length + 1}">Nada neste período.</td></tr>`}</tbody>
  <tfoot><tr class="sum"><td class="nm">${rows.length} ${label}${rows.length === 1 ? "" : label === "conta" ? "s" : "s"}</td>${cell({ ...total, campaign_id: oid ? [...(campMap.get(oid) || [])][0] : null }, true)}</tr></tfoot></table></div>
  <dialog id="colsdlg" class="card"><h3>Personalize as colunas <button class="btn ghost sm" type="button" data-close>✕</button></h3>
    <div class="colslist">${COLS.map(([k, l, d]) => `<label><input type="checkbox" value="${k}" data-def="${d}"> ${esc(l)}</label>`).join("")}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn ghost sm" type="button" data-reset>Padrão</button><button class="btn sm" type="button" data-close>Salvar</button></div></dialog>
  ${accounts.length <= 1 ? `<p class="mut" style="font-size:13px">Gasto, orçamento, IC, CPC e CTR vêm do Meta. Hoje o Letalfy só lê a conta "${esc(accounts[0]?.name || "—")}"; as campanhas das outras contas aparecem só com nome, vendas e faturamento (pelas UTMs) até as contas serem liberadas para o usuário do sistema.</p>` : ""}`;
  return page(req, { title: "Tráfego", active: "trafego", body, url });
}

// ---------------- Criativos (mesmo criativo em vários conjuntos vira uma linha) ----------------
const SUMK = ["spend", "imp", "clicks", "ic", "sales", "pend", "gross", "net", "v3s", "vthru", "vp25", "vp50", "vp75", "vp100"];
const hookRate = (g) => g.v3s && g.imp ? g.v3s / g.imp : null;
const bodyRate = (g) => g.v3s ? g.vp75 / g.v3s : null;

/** Tabela por peça (hook, body, ângulo): soma todos os anúncios que usam a mesma peça. */
function pieceTable(title, map, T, hint, mode = "hook") {
  const rows = [...map.entries()].sort((x, y) => y[1].spend - x[1].spend);
  if (!rows.length) return "";
  const ok = rows.filter(([, r]) => r.sales >= 2);
  const best = ok.length > 1 ? ok.reduce((m, r) => (r[1].spend / r[1].sales < m[1].spend / m[1].sales ? r : m)) : null;
  const rate = mode === "body" ? bodyRate : hookRate;
  const hrs = rows.map(([, r]) => rate(r)).filter((x) => x != null);
  const bestHook = mode !== "none" && hrs.length > 1 ? Math.max(...hrs) : null;
  return `<div class="card"><h3>${title}<span class="mut" style="font-size:12px;font-weight:600">${hint}</span></h3><div class="scroll" style="border:0"><table class="tbl"><thead><tr><th class="nm">${title.replace("Por ", "")}</th><th>Anúncios</th><th>Gasto</th><th>Assistem 3 s</th><th>Chegam a 75%</th><th>CTR</th><th>Vendas</th><th>CPA</th><th>ROAS</th><th>Lucro</th></tr></thead><tbody>
    ${rows.map(([k, r]) => { const hr = hookRate(r), br2 = bodyRate(r), pr = T.profit(r);
      return `<tr><td class="nm"><b>${esc(k)}</b> ${best && best[0] === k ? badge("vende mais barato", "good") : ""}${bestHook != null && rate(r) === bestHook ? badge(mode === "body" ? "segura mais" : "melhor gancho", "ok") : ""}</td><td>${r.n}</td><td>${brl(r.spend)}</td>
      <td class="${hr == null ? "" : hr >= 0.3 ? "pos" : hr < 0.2 ? "negv" : ""}">${hr == null ? "—" : pct(hr)}</td><td>${br2 == null ? "—" : pct(br2)}</td><td>${r.imp ? pct(r.clicks / r.imp, 2) : "—"}</td>
      <td>${num(r.sales)}</td><td>${r.sales ? brl(r.spend / r.sales) : "—"}</td><td>${mult(r.spend ? r.gross / r.spend : null)}</td><td class="${pr >= 0 ? "pos" : "negv"}">${brl(pr)}</td></tr>`; }).join("")}</tbody></table></div></div>`;
}

export async function criativos(req, env, url) {
  const { period, offers, f, campMap } = await base(env, url);
  const T = offerTools(offers, campMap);
  const [ads, ents, bes, tired] = await Promise.all([adRows(env, period, f), entities(env), breakevens(env, offers), fatigue(env, period.today)]);
  const groups = new Map();
  const blank = () => ({ n: 0, ...Object.fromEntries(SUMK.map((k) => [k, 0])) });
  const hooks = new Map(), bodies = new Map(), angles = new Map(), combos = new Map();
  const add = (map, key, a) => { if (!key) return; if (!map.has(key)) map.set(key, blank()); const m = map.get(key); m.n++; for (const k of SUMK) m[k] += a[k] || 0; };
  for (const a of ads) {
    const name = ents.get(a.ad_id)?.name || a.name || (a.u_a ? String(a.u_a).split("|")[0] : a.ad_id);
    const key = a.creative_id || name;
    if (!groups.has(key)) groups.set(key, { name, o: T.of(a.campaign_id), thumb: a.thumb, on: 0, tired: false, ...blank() });
    const g = groups.get(key);
    g.n++; g.on += ents.get(a.ad_id)?.status === "ACTIVE" ? 1 : 0; g.tired ||= tired.has(a.ad_id); g.thumb ||= a.thumb;
    for (const k of SUMK) g[k] += a[k] || 0;
    const pc = creativeParts(name);
    add(hooks, pc.hook, a); add(bodies, pc.body, a); add(angles, pc.angle, a);
    if (pc.hook && pc.body) add(combos, `${pc.hook} + ${pc.body}`, a);
  }
  const list = [...groups.values()].sort((a, b) => b.spend - a.spend);
  const cards = list.map((g) => {
    const [vt, vc] = verdict({ ...g, profit: T.profit(g) }, g.o ? bes.get(g.o.id) : null);
    const hr = hookRate(g), b75 = bodyRate(g);
    return `<div class="card"><div class="name" style="margin-bottom:10px">${g.thumb ? `<img src="${esc(g.thumb)}" alt="" loading="lazy" style="width:52px;height:52px">` : ""}<div><b>${esc(g.name)}</b><small>${g.n} anúncio(s) · ${g.on} ligado(s)</small></div></div>
      <div class="grid g3" style="gap:8px;font-size:13.5px"><div><span class="mut">Gasto</span><br><b>${brl(g.spend)}</b></div><div><span class="mut">Vendas</span><br><b>${num(g.sales)}</b></div><div><span class="mut">CPA</span><br><b>${g.sales ? brl(g.spend / g.sales) : "—"}</b></div>
      <div><span class="mut">ROAS</span><br><b>${mult(g.spend ? g.gross / g.spend : null)}</b></div><div><span class="mut">CTR</span><br><b>${g.imp ? pct(g.clicks / g.imp, 2) : "—"}</b></div><div><span class="mut">IC</span><br><b>${num(g.ic)}</b></div>
      ${hr != null ? `<div><span class="mut">Hook (3 s)</span><br><b class="${hr >= 0.3 ? "pos" : hr < 0.2 ? "negv" : ""}">${pct(hr)}</b></div><div><span class="mut">Body (75%)</span><br><b>${pct(b75)}</b></div><div><span class="mut">ThruPlay</span><br><b>${pct(g.vthru / g.v3s)}</b></div>` : ""}</div>
      <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">${badge(vt, vc)}${g.tired ? badge("cansando", "warn") : ""}${g.pend ? badge(`${g.pend} Pix pendente(s)`) : ""}</div></div>`;
  }).join("");
  const named = hooks.size || bodies.size;
  const how = `<div class="card"><h3>Como o painel separa hook e body</h3><p class="mut" style="margin:0">Pelo nome do anúncio: <b>H3 | B1 | CTA2</b> ou <b>hook-dor_body-prova</b>. Cada peça soma os números de todos os anúncios que a usam, então dá para ver qual hook vende mais em qualquer body.
    Em vídeo, <b>Assistem 3 s</b> mede o hook (bom: acima de 30%) e <b>Chegam a 75%</b> mede o body.</p></div>`;
  const body = `${topbar(url, "Criativos", period, offers)}
  ${named ? "" : how}
  <div class="sec">${pieceTable("Por hook", hooks, T, "3 primeiros segundos")}</div>
  <div class="sec">${pieceTable("Por body", bodies, T, "o resto do vídeo", "body")}</div>
  ${combos.size ? `<div class="sec">${pieceTable("Por combinação", combos, T, "hook + body", "none")}</div>` : ""}
  ${angles.size ? `<div class="sec">${pieceTable("Por ângulo", angles, T, "", "none")}</div>` : ""}
  ${named ? `<div class="sec">${how}</div>` : ""}
  <div class="grid g3 sec">${cards || `<div class="card empty">Nenhum criativo com gasto neste período.</div>`}</div>`;
  return page(req, { title: "Criativos", active: "criativos", body, url });
}

// ---------------- Financeiro ----------------
export async function financeiro(req, env, url) {
  const { period, offers, f } = await base(env, url);
  const s = await summary(env, period, f);
  const { results: exp } = await env.DB.prepare("SELECT * FROM expenses ORDER BY date DESC").all();
  const months = Math.max(1, Math.round(period.len / 30));
  const fixed = exp.filter((e) => e.kind === "fixa" && e.date <= period.to);
  const loose = exp.filter((e) => e.kind === "avulsa" && e.date >= period.from && e.date <= period.to);
  const fixedTotal = fixed.reduce((t, e) => t + e.amount_cents, 0) * (period.len >= 28 ? months : period.len / 30);
  const looseTotal = loose.reduce((t, e) => t + e.amount_cents, 0);
  const real = s.profit - fixedTotal - looseTotal;
  const lines = [["Faturamento bruto", s.gross], ["(−) Taxas do gateway", -s.fee], ["(−) Imposto", -s.tax], ["(−) Custo do produto e frete", -s.product], ["(−) Anúncios", -s.spend], ["= Lucro das vendas", s.profit], ["(−) Despesas fixas", -Math.round(fixedTotal)], ["(−) Despesas avulsas", -looseTotal]];
  const body = `${topbar(url, "Financeiro", period, offers)}
  <div class="hero ${real < 0 ? "neg" : ""}"><div class="lbl">Lucro de verdade no período</div><div class="big">${brl(real)}</div><div class="row"><span>Depois de taxas, imposto, produto, anúncios e despesas</span></div></div>
  <div class="grid g2 sec"><div class="card"><h3>Resultado</h3><div class="list">${lines.map(([l, v]) => `<div class="it"><span class="${l.startsWith("=") ? "" : "mut"}">${l}</span><b class="${v < 0 ? "negv" : ""}">${brl(v)}</b></div>`).join("")}
    <div class="it"><b>Lucro de verdade</b><b class="${real >= 0 ? "pos" : "negv"}" style="font-size:18px">${brl(real)}</b></div></div></div>
  <div class="card"><h3>Despesas</h3><form class="f" method="post" action="/despesas"><div class="grid g2" style="gap:10px"><label>Descrição<input name="name" required maxlength="80" placeholder="Utmify, ferramentas, salário…"></label>
    <label>Valor (R$)<input name="amount" required type="number" step="0.01" min="0"></label><label>Tipo<select name="kind"><option value="avulsa">Avulsa</option><option value="fixa">Fixa (todo mês)</option></select></label>
    <label>Data<input name="date" type="date" required value="${period.today}"></label></div><button class="btn">Adicionar despesa</button></form>
    <div class="list" style="margin-top:12px">${exp.slice(0, 20).map((e) => `<div class="it"><div>${esc(e.name)}<br><small class="mut">${e.kind === "fixa" ? "fixa · desde" : "avulsa ·"} ${e.date.split("-").reverse().join("/")}</small></div><div style="display:flex;gap:8px;align-items:center"><b>${brl(e.amount_cents)}</b><form method="post" action="/despesas/apagar"><input type="hidden" name="id" value="${e.id}"><button class="btn ghost sm">×</button></form></div></div>`).join("") || `<div class="empty">Nenhuma despesa.</div>`}</div></div></div>`;
  return page(req, { title: "Financeiro", active: "financeiro", body, url });
}

// ---------------- Tracking ----------------
export async function tracking(req, env, url) {
  const { period, offers, f } = await base(env, url);
  const [attr, health, bots, s, visits] = await env.DB.batch([
    env.DB.prepare(`SELECT COALESCE(attribution,'none') a, COUNT(*) n FROM orders WHERE status='approved' AND is_test=0 AND ${f.orders} AND date(created_at,'-3 hours') BETWEEN ? AND ? GROUP BY a`).bind(period.from, period.to),
    env.DB.prepare("SELECT key, ok, detail, at FROM health ORDER BY key"),
    env.DB.prepare("SELECT reason, SUM(n) n FROM bot_hits WHERE day BETWEEN ? AND ? GROUP BY reason").bind(period.from, period.to),
    env.DB.prepare(`SELECT COALESCE(SUM(spend_cents),0) spend FROM meta_insights WHERE date BETWEEN ? AND ?`).bind(period.from, period.to),
    env.DB.prepare(`SELECT COUNT(*) n FROM visits WHERE date(first_at,'-3 hours') BETWEEN ? AND ?`).bind(period.from, period.to),
  ]);
  const total = attr.results.reduce((t, r) => t + r.n, 0);
  const tracked = attr.results.filter((r) => r.a !== "none").reduce((t, r) => t + r.n, 0);
  const now = Date.now();
  const problems = [];
  const h = new Map(health.results.map((r) => [r.key, r]));
  const ms = h.get("meta_sync");
  if (!ms) problems.push("O Meta ainda não foi puxado. Cadastre o META_TOKEN na Cloudflare.");
  else if (!ms.ok) problems.push(`Meta com erro: ${ms.detail}`);
  else if (now - Date.parse(ms.at) > 45 * 60000) problems.push("O Meta não atualiza há mais de 45 minutos.");
  for (const r of health.results) if (r.key.startsWith("capi:") && !r.ok) problems.push(`API de Conversões com erro (${r.key.slice(5)}): ${r.detail}`);
  if (s.results[0].spend > 2000 && !visits.results[0].n) problems.push("Tem gasto rolando, mas nenhuma visita registrada na página. O script está instalado?");
  if (total >= 5 && tracked / total < 0.7) problems.push(`Só ${pct(tracked / total, 0)} das vendas têm anúncio de origem. Confira as UTMs dos anúncios.`);
  const lastOrder = await env.DB.prepare("SELECT MAX(created_at) at FROM orders").first();
  if (!lastOrder?.at) problems.push("Nenhum pedido recebido ainda. Ligue o webhook do checkout em /api/orders.");
  const label = (k) => k === "meta_sync" ? "Meta Ads" : k === "fx" ? "Cotação do dólar" : k.startsWith("capi:") ? `API de Conversões · ${k.split(":").slice(1).join(" · ")}` : k.startsWith("webhook:") ? `Webhook · ${k.slice(8)}` : k;
  const body = `${topbar(url, "Tracking", period, offers)}
  <div class="grid g3"><div class="card kpi"><div class="l">Vendas com anúncio de origem</div><div class="v">${total ? pct(tracked / total, 0) : "—"}</div><div class="mut" style="font-size:13px">${num(tracked)} de ${num(total)} vendas</div></div>
  <div class="card kpi"><div class="l">Visitas no período</div><div class="v">${num(visits.results[0].n)}</div></div>
  <div class="card kpi"><div class="l">Fora da conta (robôs)</div><div class="v">${num(bots.results.reduce((t, b) => t + b.n, 0))}</div><div class="mut" style="font-size:13px">${bots.results.map((b) => `${esc(b.reason.replace("_", " "))}: ${b.n}`).join(" · ") || "nenhum"}</div></div></div>
  <div class="grid g2 sec"><div class="card"><h3>Problemas agora ${problems.length ? badge(String(problems.length), "bad") : badge("tudo certo", "good")}</h3><div class="list">${problems.map((p) => `<div class="it"><span>⚠️ ${esc(p)}</span></div>`).join("") || `<div class="empty">Nenhum problema encontrado.</div>`}</div></div>
  <div class="card"><h3>De onde veio cada venda</h3>${["direct", "inherited", "visit", "none"].map((k) => { const n = attr.results.find((r) => r.a === k)?.n || 0; return `<div class="hbar"><span>${ATTR[k]}</span><b>${num(n)}</b><div class="t"><i style="width:${total ? (n / total) * 100 : 0}%;${k === "none" ? "background:var(--bad)" : ""}"></i></div></div>`; }).join("")}</div></div>
  <div class="card sec"><h3>Conexões</h3><div class="list">${health.results.map((r) => `<div class="it"><div><span class="dotst ${r.ok ? "on" : ""}" style="${r.ok ? "" : "background:var(--bad)"}"></span><b>${esc(label(r.key))}</b><br><small class="mut">${esc(r.detail)}</small></div><small class="mut">${new Date(r.at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small></div>`).join("") || `<div class="empty">Nada conectado ainda.</div>`}</div></div>`;
  return page(req, { title: "Tracking", active: "tracking", body, url });
}

// ---------------- Testes (rodadas pelo nome da campanha, ex.: "TESTE 1") ----------------
export async function testes(req, env, url) {
  const { period, offers, f, campMap } = await base(env, url);
  const T = offerTools(offers, campMap);
  const [ads, ents] = await Promise.all([adRows(env, period, f), entities(env)]);
  const re = /(teste\s*\d+|\(\d+-\d+-\d+\))/i;
  const rounds = new Map();
  for (const a of ads) {
    const cname = ents.get(a.campaign_id)?.name || "";
    const m = cname.match(re);
    if (!m) continue;
    const k = m[1].toUpperCase().replace(/\s+/g, " ");
    if (!rounds.has(k)) rounds.set(k, { camps: new Set(), ads: 0, spend: 0, sales: 0, ic: 0, gross: 0, net: 0, pend: 0, profit: 0 });
    const r = rounds.get(k); r.camps.add(a.campaign_id); r.ads++; r.profit += T.profit(a, T.of(a.campaign_id));
    for (const x of ["spend", "sales", "ic", "gross", "net", "pend"]) r[x] += a[x] || 0;
  }
  const list = [...rounds.entries()].sort((a, b) => b[1].spend - a[1].spend);
  const body = `${topbar(url, "Testes", period, offers)}
  <p class="mut">Cada rodada é criada sozinha pelo nome da campanha: "TESTE 1", "Teste 2", "(1-3-1)" etc.</p>
  <div class="grid g3">${list.map(([k, r]) => `<div class="card"><h3><span style="color:var(--txt);font-size:16px">${esc(k)}</span>${badge(r.profit >= 0 ? "no azul" : "no vermelho", r.profit >= 0 ? "good" : "bad")}</h3>
    <div class="grid g3" style="gap:8px;font-size:13.5px"><div><span class="mut">Gasto</span><br><b>${brl(r.spend)}</b></div><div><span class="mut">Vendas</span><br><b>${num(r.sales)}</b></div><div><span class="mut">CPA</span><br><b>${r.sales ? brl(r.spend / r.sales) : "—"}</b></div>
    <div><span class="mut">IC</span><br><b>${num(r.ic)}</b></div><div><span class="mut">Pendentes</span><br><b>${num(r.pend)}</b></div><div><span class="mut">Lucro</span><br><b class="${r.profit >= 0 ? "pos" : "negv"}">${brl(r.profit)}</b></div></div>
    <p class="mut" style="font-size:12.5px;margin:10px 0 0">${r.camps.size} campanha(s) · ${r.ads} anúncio(s)</p></div>`).join("") || `<div class="card empty">Nenhuma rodada de teste neste período.</div>`}</div>`;
  return page(req, { title: "Testes", active: "testes", body, url });
}

// ---------------- Ajustes: pixels, credenciais de API, contas de anúncio ----------------
const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
const chk = (name, on, label) => `<label style="display:flex;gap:10px;align-items:center;flex-direction:row;color:var(--txt)"><input type="checkbox" name="${name}" value="1" ${on ? "checked" : ""} style="width:20px;height:20px;min-height:0"> ${label}</label>`;

function pixelForm(p, offers) {
  const v = p || { ic_mode: "auto", checkout_urls: "checkout", purchase_mode: "approved", value_mode: "gross", send_ip: 1, browser_pixel: 1, enabled: 1 };
  return `<form class="f" method="post" action="/pixels" autocomplete="off">${p ? `<input type="hidden" name="id" value="${esc(p.id)}">` : ""}
  <div class="grid g2" style="gap:10px"><label>Nome<input name="name" required maxlength="80" value="${esc(v.name || "")}" placeholder="Nome do pixel"></label>
  <label>ID do pixel da Meta<input name="pixel_id" required inputmode="numeric" value="${esc(v.pixel_id || "")}" placeholder="Só números"></label></div>
  <label>Token da API de Conversões ${p ? "(deixe vazio para manter o atual)" : ""}<input name="token" type="password" autocomplete="new-password" placeholder="${p?.token_enc ? "•••••••• guardado" : "Gerenciador de Eventos › Configurações › Gerar token"}"></label>
  <div class="grid g2" style="gap:10px"><label>Oferta${sel("offer_id", [["", "Qualquer"], ...offers.map((o) => [o.id, esc(o.name)])], v.offer_id ?? "")}</label>
  <label>Produtos (vazio = qualquer)<input name="products" value="${esc(v.products || "")}" placeholder="vazio = qualquer produto"></label></div>
  <h3 style="margin:8px 0 0">Initiate Checkout</h3>
  <div class="grid g2" style="gap:10px"><label>Envio${sel("ic_mode", [["auto", "Automático (botão de compra ou link do checkout)"], ["text", "Só botões com o texto abaixo"], ["off", "Desabilitado"]], v.ic_mode)}</label>
  <label>Texto do botão de compra<input name="ic_texts" value="${esc(v.ic_texts || "")}" placeholder="comprar agora, finalizar compra"></label></div>
  <label>Endereço do checkout (link ou caminho da página)<input name="checkout_urls" value="${esc(v.checkout_urls || "")}" placeholder="/checkout, pay.kiwify.com.br"></label>
  <h3 style="margin:8px 0 0">Purchase</h3>
  <div class="grid g2" style="gap:10px"><label>Quando enviar${sel("purchase_mode", [["approved", "Apenas vendas aprovadas"], ["approved_pending", "Aprovadas e Pix gerado"]], v.purchase_mode)}</label>
  <label>Valor${sel("value_mode", [["gross", "Valor da venda"], ["net", "Valor que você recebe"]], v.value_mode)}</label></div>
  ${chk("browser_pixel", v.browser_pixel, "Carregar o Pixel no navegador também (desmarque se a página já tem o Pixel)")}
  ${chk("send_ip", v.send_ip, "Enviar IP do cliente (melhora a correspondência)")}
  ${chk("enabled", v.enabled, "Ativo")}
  <button class="btn">${p ? "Salvar alterações" : "Adicionar pixel"}</button></form>`;
}

async function pixelsTab(env, origin, offers) {
  const { results: px } = await env.DB.prepare("SELECT * FROM pixels ORDER BY created_at").all();
  const { results: log } = await env.DB.prepare("SELECT pixel, event, SUM(ok) ok, SUM(err) err, SUM(value_cents) v, MAX(CASE WHEN err>0 THEN last_error END) e, SUM(CASE WHEN day=date('now','-3 hours') THEN ok END) hoje FROM pixel_log WHERE day >= date('now','-3 hours','-6 days') GROUP BY pixel, event").all();
  const st = (id, ev) => log.find((l) => l.pixel === id && l.event === ev) || {};
  const cards = px.map((p) => {
    const pv = st(p.id, "PageView"), ic = st(p.id, "InitiateCheckout"), pu = st(p.id, "Purchase");
    const errs = [pv, ic, pu].filter((x) => x.err);
    return `<div class="card"><h3><span style="color:var(--txt);font-size:16px">${esc(p.name)}</span>${p.enabled ? (p.token_enc ? badge("ativo", "good") : badge("sem token", "warn")) : badge("desativado")}</h3>
    <p class="mut" style="margin:0 0 10px;font-size:13px">Pixel ${esc(p.pixel_id)} · ${p.offer_id ? esc(offers.find((o) => o.id === p.offer_id)?.name || "oferta") : "qualquer oferta"} · IC ${p.ic_mode === "off" ? "desligado" : p.ic_mode === "text" ? "por texto" : "automático"} · Purchase ${p.purchase_mode === "approved" ? "só aprovadas" : "aprovadas e Pix gerado"}</p>
    <div class="grid g3" style="gap:8px;font-size:13.5px"><div><span class="mut">PageView 7d</span><br><b>${num(pv.ok || 0)}</b></div><div><span class="mut">IC 7d</span><br><b>${num(ic.ok || 0)}</b></div><div><span class="mut">Purchase 7d</span><br><b>${num(pu.ok || 0)}</b> <small class="mut">${brl(pu.v || 0)}</small></div></div>
    ${errs.length ? `<p class="negv" style="font-size:13px">${errs.reduce((t, x) => t + x.err, 0)} erro(s): ${esc(errs.find((x) => x.e)?.e || "")}</p>` : ""}
    <p class="mut" style="font-size:13px;margin:12px 0 4px">Cole no &lt;head&gt; da página (no lugar do script do pixel da Utmify):</p>
    <div class="code">&lt;script src="${origin}/p/${p.id}.js" async&gt;&lt;/script&gt;</div>
    <details style="margin-top:10px"><summary class="btn ghost sm" style="display:inline-flex">Editar</summary><div style="margin-top:12px">${pixelForm(p, offers)}
    <form method="post" action="/pixels/apagar" style="margin-top:8px"><input type="hidden" name="id" value="${p.id}"><button class="btn ghost sm" onclick="return confirm('Apagar o pixel ${esc(p.name)}?')">Apagar pixel</button></form></div></details></div>`;
  }).join("");
  return `<div class="grid g2">${cards}<div class="card"><h3>Adicionar pixel</h3>${pixelForm(null, offers)}
  <p class="mut" style="font-size:12.5px">O token fica criptografado no banco e nunca vai para a página. O Purchase sai pelo servidor quando a venda chega pelo webhook (só vendas recentes: reenvio de histórico não dispara evento).</p></div></div>`;
}

async function apiTab(env, origin, created) {
  const { results: toks } = await env.DB.prepare("SELECT * FROM api_tokens ORDER BY created_at").all();
  const fmt = (d) => d ? new Date(d.replace(" ", "T") + (d.includes("Z") ? "" : "Z")).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";
  return `${created ? `<div class="card" style="border-color:var(--acc);margin-bottom:14px"><h3 style="color:var(--acc)">Credencial "${esc(created.name)}" criada: copie agora, ela não aparece de novo</h3><div class="code">${esc(created.token)}</div></div>` : ""}
  <div class="grid g2"><div class="card"><h3>Como o checkout manda as vendas</h3><p class="mut" style="margin-top:0">Mesmo formato da API da Utmify. No checkout, troque só o endereço e o token:</p>
  <div class="code">POST ${origin}/api-credentials/orders
header  x-api-token: &lt;sua credencial&gt;</div>
  <p class="mut" style="font-size:13px">Para reenviar vendas antigas sem disparar eventos no pixel, mande <b>"backfill": true</b> no JSON. Campos extras aceitos: fbc, fbp, visitorId, eventId, customer.userAgent.</p></div>
  <div class="card"><h3>Credenciais de API</h3><div class="list">${toks.map((t) => `<div class="it"><div><b>${esc(t.name)}</b><br><small class="mut">criada ${fmt(t.created_at)} · último uso ${fmt(t.last_used_at)}</small></div><form method="post" action="/tokens/apagar"><input type="hidden" name="id" value="${t.id}"><button class="btn ghost sm" onclick="return confirm('Apagar a credencial ${esc(t.name)}? O checkout que usa ela para de enviar vendas.')">Apagar</button></form></div>`).join("") || `<div class="empty">Nenhuma credencial ainda.</div>`}</div>
  <form class="f" method="post" action="/tokens" style="margin-top:12px"><label>Nome<input name="name" required maxlength="60" placeholder="Nome da loja ou checkout"></label><button class="btn">Criar credencial</button></form></div></div>`;
}

async function contasTab(env) {
  const acc = (await env.DB.prepare("SELECT value FROM settings WHERE key='meta_accounts'").first())?.value || "";
  let seen = [];
  try { seen = JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key='meta_seen'").first())?.value || "[]"); } catch {}
  const { results: spent } = await env.DB.prepare("SELECT account_id, MIN(date) de, SUM(spend_cents) s FROM meta_insights GROUP BY account_id").all();
  return `<div class="grid g2"><div class="card"><h3>Contas que o Letalfy enxerga</h3><div class="list">${seen.map((a) => { const sp = spent.find((x) => x.account_id === a.id); return `<div class="it"><div><b>${esc(a.name)}</b><br><small class="mut">${esc(a.id)} · ${a.status === 1 ? "ativa" : "desativada"}${sp ? ` · dados desde ${sp.de.split("-").reverse().join("/")}` : ""}</small></div><b>${sp ? brl(sp.s) : "—"}</b></div>`; }).join("") || `<div class="empty">Nenhuma conta ainda.</div>`}</div>
  <p class="mut" style="font-size:13px">Falta conta? No Gerenciador de Negócios: Configurações › Usuários do sistema › Letalfy › Atribuir ativos › Contas de anúncio, e marque cada conta. Ela aparece aqui em até 15 minutos, com 90 dias de histórico.</p></div>
  <div class="card"><h3>Filtrar contas</h3><form class="f" method="post" action="/config"><label>Puxar só estas contas (IDs separados por vírgula; vazio = todas)<input name="meta_accounts" value="${esc(acc)}"></label><button class="btn">Salvar</button></form></div></div>`;
}

async function taxasTab(env) {
  const st = Object.fromEntries((await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('tax_pct','gw_pct','gw_fixed_cents')").all()).results.map((r) => [r.key, r.value]));
  const n = (v) => (v == null || v === "" ? "" : String(v).replace(".", ","));
  return `<div class="grid g2"><div class="card"><h3>Taxas e impostos padrão</h3>
    <form class="f" method="post" action="/taxas"><label>Imposto sobre o faturamento (%)<input name="tax_pct" inputmode="decimal" value="${n(st.tax_pct)}" placeholder="ex.: 6"></label>
    <div class="grid g2" style="gap:10px"><label>Taxa do gateway (%)<input name="gw_pct" inputmode="decimal" value="${n(st.gw_pct)}" placeholder="ex.: 3,99"></label>
    <label>Taxa fixa por venda (R$)<input name="gw_fixed" inputmode="decimal" value="${st.gw_fixed_cents ? n((st.gw_fixed_cents / 100).toFixed(2)) : ""}" placeholder="ex.: 1,00"></label></div>
    <button class="btn">Salvar e recalcular</button></form></div>
    <div class="card"><h3>Como o lucro é calculado</h3><p class="mut" style="margin-top:0">Lucro = faturamento − taxa do gateway − custo dos produtos − imposto − anúncios.</p>
    <p class="mut">A taxa do gateway só é estimada quando o checkout não manda a taxa real. O custo é o de cada produto (aba Ofertas). O imposto de uma oferta pode ser diferente do padrão (Ofertas › Ajustes da oferta). Ao salvar, todas as vendas antigas são recalculadas.</p></div></div>`;
}

export async function config(req, env, url, created = null) {
  const { period, offers } = await base(env, url);
  const origin = url.origin;
  const aba = created ? "api" : (url.searchParams.get("aba") || "pixels");
  const tabs = [["pixels", "Pixels"], ["api", "Webhooks e API"], ["taxas", "Taxas e impostos"], ["contas", "Contas de anúncio"], ["sessao", "Sessão"]];
  let inner;
  if (aba === "api") inner = await apiTab(env, origin, created);
  else if (aba === "contas") inner = await contasTab(env);
  else if (aba === "taxas") inner = await taxasTab(env);
  else if (aba === "sessao") inner = `<div class="card"><h3>Sessão</h3><p class="mut" style="margin-top:0">Versão ${esc((await import("./ui.js")).VERSION)}</p><form method="post" action="/sair"><button class="btn ghost">Sair deste aparelho</button></form></div>`;
  else inner = await pixelsTab(env, origin, offers);
  const body = `${topbar(url, "Integrações", period, offers, { periods: false, offerFilter: false })}
  <div class="tabs2">${tabs.map(([k, l]) => `<a class="chip ${aba === k ? "on" : ""}" data-nav href="/config?aba=${k}">${l}</a>`).join("")}</div>${inner}`;
  return page(req, { title: "Integrações", active: "config", body, url });
}
