import { esc, brl, num, pct, mult, page, topbar, delta, spark, kpi, badge, dailyChart, hoursChart } from "./ui.js";
import { parsePeriod, offerCampaigns, offerFilters, summary, daily, breakdowns, adRows, entities, fatigue, breakevens, verdict } from "./data.js";

async function base(env, url) {
  const period = parsePeriod(url);
  const { results: offers } = await env.DB.prepare("SELECT * FROM offers ORDER BY name").all();
  const oid = Number(url.searchParams.get("o")) || null;
  const campMap = await offerCampaigns(env, offers);
  const f = offerFilters(oid, campMap);
  return { period, offers, oid, campMap, f };
}

/** Oferta de cada campanha e lucro real de uma linha (desconta custo do produto e imposto da oferta). */
function offerTools(offers, campMap) {
  const byId = new Map(offers.map((o) => [o.id, o]));
  const of = (cid) => { for (const [id, set] of campMap) if (set.has(cid)) return byId.get(id) || null; return null; };
  const profit = (t, o) => (t.net || 0) - Math.round((t.gross || 0) * ((o?.product_cost_pct || 0) + (o?.tax_pct || 0)) / 100) - (t.spend || 0);
  return { of, profit };
}

const METHOD = { pix: "Pix", card: "Cartão", boleto: "Boleto", other: "Outros" };
const STATUS = { approved: ["Pago", "good"], pending: ["Pendente", "warn"], refused: ["Recusado", "bad"], refunded: ["Reembolsado", "bad"], chargeback: ["Chargeback", "bad"] };
const ATTR = { direct: "Direto pelo anúncio", inherited: "Herdado (upsell)", visit: "Recuperado pela visita", none: "Sem origem" };

// ---------------- Geral ----------------
export async function geral(req, env, url) {
  const { period, offers, f, oid, campMap } = await base(env, url);
  const T = offerTools(offers, campMap);
  const prev = { from: period.prevFrom, to: period.prevTo };
  const [cur, old, days, br, ads, ents, bes, recent, pix] = await Promise.all([
    summary(env, period, f, offers), summary(env, prev, f, offers), daily(env, period, f), breakdowns(env, period, f),
    adRows(env, period, f), entities(env), breakevens(env, offers),
    env.DB.prepare(`SELECT id, status, method, gross_cents, created_at, kind, attribution, (SELECT name FROM order_items WHERE order_id=orders.id ORDER BY price_cents DESC LIMIT 1) produto
      FROM orders WHERE is_test=0 AND ${f.orders} ORDER BY created_at DESC LIMIT 8`).all(),
    env.DB.prepare(`SELECT id, name, phone, gross_cents, created_at FROM orders WHERE status='pending' AND phone IS NOT NULL AND is_test=0 AND ${f.orders}
      AND created_at >= datetime('now','-7 days') ORDER BY created_at DESC LIMIT 50`).all(),
  ]);
  const sp = (k) => spark(days.map((d) => d[k]));

  // Copiloto: nunca manda escalar com o período no prejuízo
  const scored = ads.map((a) => { const o = T.of(a.campaign_id); return { ...a, o, v: verdict({ ...a, profit: T.profit(a, o) }, o ? bes.get(o.id) : null) }; });
  const best = scored.filter((a) => a.v[0] === "Escalar").sort((a, b) => a.spend / a.sales - b.spend / b.sales)[0];
  const worst = scored.filter((a) => a.v[0] === "Pausar").sort((a, b) => b.spend - a.spend)[0];
  const nm = (a) => esc(ents.get(a.ad_id)?.name || a.name || `anúncio ${a.ad_id}`);
  let cop, tone = "";
  if (!cur.spend && !cur.sales) cop = "Ainda sem gasto nem vendas neste período. Assim que o Meta e o checkout mandarem dados, eu digo o que fazer.";
  else if (cur.profit < 0) { tone = "bad"; cop = `Período no prejuízo (${brl(cur.profit)}). Não é hora de escalar.${worst ? ` Comece pausando <b>${nm(worst)}</b>: gastou ${brl(worst.spend)} com ${worst.sales} venda(s).` : " Segure os orçamentos e olhe a aba Tráfego."}`; }
  else if (best) cop = `Lucro de ${brl(cur.profit)} no período. <b>${nm(best)}</b> está com custo por venda de ${brl(best.spend / best.sales)}${best.o && bes.get(best.o.id) ? `, abaixo do equilíbrio (${brl(bes.get(best.o.id))})` : ""}: dá para subir o orçamento em 20%.`;
  else if (worst) { tone = "warn"; cop = `Período no azul (${brl(cur.profit)}), mas <b>${nm(worst)}</b> está queimando verba: ${brl(worst.spend)} com ${worst.sales} venda(s). Pause ou troque o criativo.`; }
  else cop = `Período no azul (${brl(cur.profit)}). Mantenha os orçamentos e espere mais vendas antes de escalar.`;

  const hero = `<div class="hero ${cur.profit < 0 ? "neg" : ""}"><div class="lbl">Lucro líquido · ${period.from === period.to ? period.from.split("-").reverse().join("/") : `${period.from.split("-").reverse().join("/")} a ${period.to.split("-").reverse().join("/")}`}</div>
    <div class="big">${brl(cur.profit)}</div><div class="row"><span>${delta(cur.profit, old.profit)} vs. período anterior</span><span>ROI ${mult(cur.roi)}</span><span>Margem ${cur.gross ? pct(cur.profit / cur.gross) : "—"}</span></div></div>`;

  const kpis = `<div class="grid g4 sec">
    ${kpi("Faturamento", brl(cur.gross), { d: delta(cur.gross, old.gross), sp: sp("gross") })}
    ${kpi("Gasto com anúncios", brl(cur.spend), { d: delta(cur.spend, old.spend, { invert: true }), sp: spark(days.map((d) => d.spend), "#f59e0b") })}
    ${kpi("ROAS", mult(cur.roas), { d: delta(cur.roas, old.roas) })}
    ${kpi("Custo por venda (CPA)", brl(cur.cpa), { d: delta(cur.cpa, old.cpa, { invert: true }), hint: "Gasto ÷ vendas principais (sem contar bump e upsell)" })}
    ${kpi("Vendas aprovadas", num(cur.sales), { d: delta(cur.sales, old.sales), sp: sp("sales") })}
    ${kpi("Pix pendentes", `${num(cur.pending)} <small class="mut" style="font-size:14px">${brl(cur.pendingValue)}</small>`, { d: delta(cur.pending, old.pending) })}
    ${kpi("Ticket médio", brl(cur.ticket), { d: delta(cur.ticket, old.ticket) })}
    ${kpi("Taxa de checkout", pct(cur.checkoutRate), { d: delta(cur.checkoutRate, old.checkoutRate), hint: "Vendas principais ÷ checkouts iniciados (Meta)" })}
  </div>`;

  const steps = [["Cliques", cur.clicks], ["Visitas", cur.lpv], ["Checkouts", cur.ic], ["Pix gerados", cur.created], ["Vendas", cur.sales]];
  const fmax = Math.max(...steps.map((s) => s[1]), 1);
  const funnel = `<div class="card funnel"><h3>Funil</h3>${steps.map(([l, v], i) => `<div class="st"><span class="lab">${l}</span><div class="bar" style="width:${Math.max(2, (v / fmax) * 100)}%"></div><span class="val">${num(v)}</span>
    ${i ? `<span class="cv">${steps[i - 1][1] ? pct(v / steps[i - 1][1]) : "—"} da etapa anterior</span>` : ""}</div>`).join("")}</div>`;

  const wfRows = [["Faturamento", cur.gross, "tot"], ["Taxas", -cur.fee, "neg"], ["Imposto", -cur.tax, "neg"], ["Custo produto", -cur.product, "neg"], ["Anúncios", -cur.spend, "neg"], ["Lucro", cur.profit, cur.profit >= 0 ? "pos" : "neg"]];
  const wmax = Math.max(...wfRows.map((r) => Math.abs(r[1])), 1);
  const wf = `<div class="card wf"><h3>De onde vem o lucro</h3>${wfRows.map(([l, v, c]) => `<div class="r"><span class="mut">${l}</span><div class="b ${c}" style="width:${Math.max(1, (Math.abs(v) / wmax) * 100)}%"></div><span class="n">${brl(v)}</span></div>`).join("")}</div>`;

  const mtot = br.methods.reduce((s, m) => s + (m.ok || 0), 0) || 1;
  const methods = `<div class="card"><h3>Vendas por pagamento</h3>${br.methods.length ? br.methods.map((m) => `<div class="hbar"><span>${METHOD[m.method] || m.method} · ${num(m.ok)} de ${num(m.n)} <span class="mut">(${pct(m.n ? m.ok / m.n : null, 0)} aprovação)</span></span><b>${brl(m.v || 0)}</b><div class="t"><i style="width:${((m.ok || 0) / mtot) * 100}%"></i></div></div>`).join("") : `<div class="empty">Nenhum pedido.</div>`}</div>`;
  const ptot = Math.max(...br.products.map((p) => p.v), 1);
  const products = `<div class="card"><h3>Vendas por produto</h3>${br.products.length ? br.products.map((p) => `<div class="hbar"><span>${esc(p.name)} ${p.role !== "main" ? badge(p.role === "bump" ? "bump" : "upsell") : ""} <span class="mut">· ${num(p.n)}</span></span><b>${brl(p.v)}</b><div class="t"><i style="width:${(p.v / ptot) * 100}%"></i></div></div>`).join("") : `<div class="empty">Nenhuma venda.</div>`}</div>`;

  const last = `<div class="card"><h3>Últimos pedidos</h3><div class="list">${recent.results.length ? recent.results.map((o) => `<div class="it"><div><b>${esc(o.produto || "Pedido")}</b>${o.kind === "upsell" ? " " + badge("upsell") : ""}<br><small class="mut">${new Date(o.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${METHOD[o.method] || ""} · ${ATTR[o.attribution] || "—"}</small></div><div style="text-align:right"><b>${brl(o.gross_cents)}</b><br>${badge(...(STATUS[o.status] || [o.status]))}</div></div>`).join("") : `<div class="empty">Nenhum pedido ainda.</div>`}</div></div>`;

  const wa = (p, n, v) => `https://wa.me/55${String(p).replace(/^55/, "")}?text=${encodeURIComponent(`Oi ${String(n || "").split(" ")[0]}! Vi que você gerou um Pix de ${brl(v)} e ainda não finalizou. Posso te ajudar?`)}`;
  const recover = `<div class="card"><h3>Recuperar Pix (7 dias) ${badge(`${pix.results.length}`, "warn")}</h3><div class="list">${pix.results.length ? pix.results.slice(0, 8).map((o) => `<div class="it"><div><b>${esc(o.name || "Cliente")}</b><br><small class="mut">${new Date(o.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${brl(o.gross_cents)}</small></div><a class="btn sm" target="_blank" rel="noopener" href="${wa(o.phone, o.name, o.gross_cents)}">WhatsApp</a></div>`).join("") : `<div class="empty">Nenhum Pix pendente para recuperar.</div>`}${pix.results.length > 8 ? `<p class="mut" style="font-size:13px;margin:8px 0 0">+ ${pix.results.length - 8} mais antigos</p>` : ""}</div></div>`;

  const body = `${topbar(url, "Geral", period, offers)}
  <div class="copilot ${tone}"><span class="dot"></span><div><b>O que fazer agora</b>${cop}</div></div>
  ${hero}${kpis}
  <div class="grid g2 sec"><div class="card"><h3>Resultado por dia</h3>${dailyChart(days)}</div>${funnel}</div>
  <div class="grid g2 sec">${wf}<div class="card"><h3>Vendas por horário</h3>${hoursChart(br.hours)}</div></div>
  <div class="grid g2 sec">${methods}${products}</div>
  <div class="grid g2 sec">${last}${recover}</div>`;
  return page(req, { title: "Geral", active: "geral", body, url });
}

// ---------------- Tráfego ----------------
export async function trafego(req, env, url) {
  const { period, offers, f, oid, campMap } = await base(env, url);
  const [ads, ents, bes, tired] = await Promise.all([adRows(env, period, f), entities(env), breakevens(env, offers), fatigue(env, period.today)]);
  const onlyOn = url.searchParams.get("ativos") === "1";
  const T = offerTools(offers, campMap);
  const add = (a, b) => { for (const k of ["spend", "imp", "clicks", "lpv", "ic", "sales", "allsales", "pend", "gross", "net"]) a[k] = (a[k] || 0) + (b[k] || 0); return a; };

  const camps = new Map();
  for (const a of ads) {
    const cid = a.campaign_id || "?", sid = a.adset_id || "?";
    if (!camps.has(cid)) camps.set(cid, { id: cid, sets: new Map(), t: {} });
    const c = camps.get(cid); add(c.t, a);
    if (!c.sets.has(sid)) c.sets.set(sid, { id: sid, ads: [], t: {} });
    const s = c.sets.get(sid); add(s.t, a); s.ads.push(a);
  }
  const isOn = (id) => (ents.get(id)?.status || "") === "ACTIVE";
  const total = {}; let totalProfit = 0;
  for (const c of camps.values()) { add(total, c.t); totalProfit += T.profit(c.t, T.of(c.id)); }

  const cells = (t, o, ent, noVerdict = false, fixedProfit = null) => {
    const profit = fixedProfit ?? T.profit(t, o);
    const [vt, vc] = noVerdict ? ["—", ""] : verdict({ ...t, profit }, o ? bes.get(o.id) : null);
    return `<td>${brl(t.spend)}</td><td><b>${num(t.sales)}</b></td><td>${t.sales ? brl(t.spend / t.sales) : "—"}</td><td class="${profit >= 0 ? "pos" : "negv"}"><b>${brl(profit)}</b></td><td>${noVerdict ? "—" : badge(vt, vc)}</td><td>${num(t.ic)}</td><td>${num(t.pend)}</td><td>${mult(t.spend ? t.gross / t.spend : null)}</td>
      <td>${ent?.budget != null ? brl(ent.budget, false) + "/dia" : "—"}</td><td>${t.imp ? pct(t.clicks / t.imp, 2) : "—"}</td><td>${t.clicks ? brl(t.spend / t.clicks) : "—"}</td>`;
  };
  const head = `<tr><th>Campanha › conjunto › anúncio</th><th>Gasto</th><th>Vendas</th><th>CPA</th><th>Lucro</th><th>Veredito</th><th>IC</th><th>Pendentes</th><th>ROAS</th><th>Orçamento</th><th>CTR</th><th>CPC</th></tr>`;
  const rows = [...camps.values()].sort((a, b) => b.t.spend - a.t.spend).filter((c) => !onlyOn || isOn(c.id)).map((c) => {
    const ce = ents.get(c.id), be = T.of(c.id);
    const sets = [...c.sets.values()].sort((a, b) => b.t.spend - a.t.spend).filter((s) => !onlyOn || isOn(s.id)).map((s) => {
      const se = ents.get(s.id);
      const adsH = s.ads.sort((a, b) => b.spend - a.spend).filter((a) => !onlyOn || isOn(a.ad_id)).map((a) => {
        const ae = ents.get(a.ad_id);
        return `<tr class="lv2"><td><div class="name">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" loading="lazy">` : ""}<div><span class="dotst ${isOn(a.ad_id) ? "on" : ""}"></span>${esc(ae?.name || a.name || a.ad_id)}${tired.has(a.ad_id) ? " " + badge("cansando", "warn") : ""}</div></div></td>${cells(a, be, null)}</tr>`;
      }).join("");
      return `<tr class="lv1"><td><span class="dotst ${isOn(s.id) ? "on" : ""}"></span>${esc(se?.name || s.id)}</td>${cells(s.t, be, se)}</tr>${adsH}`;
    }).join("");
    return `<tr><td><b><span class="dotst ${isOn(c.id) ? "on" : ""}"></span>${esc(ce?.name || c.id)}</b></td>${cells(c.t, be, ce)}</tr>${sets}`;
  }).join("");

  const qs = new URLSearchParams(url.search); qs.set("ativos", onlyOn ? "0" : "1");
  const body = `${topbar(url, "Tráfego", period, offers)}
  <div class="tabs2"><a class="chip ${onlyOn ? "on" : ""}" data-nav href="/trafego?${qs}">Só ligados</a>${tired.size ? badge(`${tired.size} anúncio(s) cansando: CTR caiu mais de 30%`, "warn") : ""}</div>
  ${camps.size ? `<div class="scroll"><table class="tbl"><thead>${head}</thead><tbody>${rows}<tr class="sum"><td>Total</td>${cells(total, oid ? offers.find((x) => x.id === oid) : null, null, !oid, totalProfit)}</tr></tbody></table></div>`
    : `<div class="card empty">Nenhum gasto ou venda com anúncio neste período.</div>`}
  <p class="mut" style="font-size:13px">Veredito: compara o custo por venda com o ponto de equilíbrio da oferta (quanto sobra de cada venda principal contando bump, upsell, taxas, imposto e reembolso). Cadastre custo e imposto em Ofertas para ele ficar preciso.</p>`;
  return page(req, { title: "Tráfego", active: "trafego", body, url });
}

// ---------------- Criativos (mesmo criativo em vários conjuntos vira uma linha) ----------------
export async function criativos(req, env, url) {
  const { period, offers, f, campMap } = await base(env, url);
  const T = offerTools(offers, campMap);
  const [ads, ents, bes, tired] = await Promise.all([adRows(env, period, f), entities(env), breakevens(env, offers), fatigue(env, period.today)]);
  const groups = new Map();
  for (const a of ads) {
    const name = ents.get(a.ad_id)?.name || a.name || a.ad_id;
    const key = a.creative_id || name;
    if (!groups.has(key)) groups.set(key, { name, o: T.of(a.campaign_id), thumb: a.thumb, n: 0, on: 0, tired: false, spend: 0, imp: 0, clicks: 0, ic: 0, sales: 0, pend: 0, gross: 0, net: 0 });
    const g = groups.get(key);
    g.n++; g.on += ents.get(a.ad_id)?.status === "ACTIVE" ? 1 : 0; g.tired ||= tired.has(a.ad_id); g.thumb ||= a.thumb;
    for (const k of ["spend", "imp", "clicks", "ic", "sales", "pend", "gross", "net"]) g[k] += a[k] || 0;
  }
  // Ângulos pelo padrão de nome: angulo_gancho_formato_versao
  const angles = new Map();
  for (const g of groups.values()) {
    const parts = String(g.name).toLowerCase().split(/[_\s-]+/);
    const ang = parts.length >= 3 ? parts[0] : null;
    if (!ang) continue;
    if (!angles.has(ang)) angles.set(ang, { n: 0, spend: 0, sales: 0, gross: 0, net: 0, profit: 0 });
    const a = angles.get(ang); a.n++; a.profit += T.profit(g, g.o); for (const k of ["spend", "sales", "gross", "net"]) a[k] += g[k];
  }
  const list = [...groups.values()].sort((a, b) => b.spend - a.spend);
  const cards = list.map((g) => {
    const [vt, vc] = verdict({ ...g, profit: T.profit(g, g.o) }, g.o ? bes.get(g.o.id) : null);
    return `<div class="card"><div class="name" style="margin-bottom:10px">${g.thumb ? `<img src="${esc(g.thumb)}" alt="" loading="lazy" style="width:52px;height:52px">` : ""}<div><b>${esc(g.name)}</b><small>${g.n} anúncio(s) · ${g.on} ligado(s)</small></div></div>
      <div class="grid g3" style="gap:8px;font-size:13.5px"><div><span class="mut">Gasto</span><br><b>${brl(g.spend)}</b></div><div><span class="mut">Vendas</span><br><b>${num(g.sales)}</b></div><div><span class="mut">CPA</span><br><b>${g.sales ? brl(g.spend / g.sales) : "—"}</b></div>
      <div><span class="mut">ROAS</span><br><b>${mult(g.spend ? g.gross / g.spend : null)}</b></div><div><span class="mut">CTR</span><br><b>${g.imp ? pct(g.clicks / g.imp, 2) : "—"}</b></div><div><span class="mut">IC</span><br><b>${num(g.ic)}</b></div></div>
      <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">${badge(vt, vc)}${g.tired ? badge("cansando", "warn") : ""}${g.pend ? badge(`${g.pend} Pix pendente(s)`) : ""}</div></div>`;
  }).join("");
  const angRows = [...angles.entries()].sort((a, b) => b[1].spend - a[1].spend);
  const body = `${topbar(url, "Criativos", period, offers)}
  <div class="card"><h3>Desempenho por ângulo</h3>${angRows.length ? `<div class="scroll" style="border:0"><table class="tbl"><thead><tr><th>Ângulo</th><th>Criativos</th><th>Gasto</th><th>Vendas</th><th>CPA</th><th>ROAS</th><th>Lucro</th></tr></thead><tbody>
    ${angRows.map(([k, a]) => `<tr><td><b>${esc(k)}</b></td><td>${a.n}</td><td>${brl(a.spend)}</td><td>${num(a.sales)}</td><td>${a.sales ? brl(a.spend / a.sales) : "—"}</td><td>${mult(a.spend ? a.gross / a.spend : null)}</td><td class="${a.profit >= 0 ? "pos" : "negv"}">${brl(a.profit)}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="mut">Nomeie os anúncios como <b>angulo_gancho_formato_versao</b> (ex.: <i>presente_pergunta_video_v1</i>) e o painel soma o desempenho de cada ângulo aqui.</p>`}</div>
  <div class="grid g3 sec">${cards || `<div class="card empty">Nenhum criativo com gasto neste período.</div>`}</div>`;
  return page(req, { title: "Criativos", active: "criativos", body, url });
}

// ---------------- Ofertas ----------------
export async function ofertasPage(req, env, url) {
  const { period, offers, campMap } = await base(env, url);
  const bes = await breakevens(env, offers);
  const rows = await Promise.all(offers.map(async (o) => ({ o, s: await summary(env, period, offerFilters(o.id, campMap), [o]) })));
  const cards = rows.map(({ o, s }) => `<div class="card"><h3><span style="color:var(--txt);font-size:16px">${esc(o.name)}</span>${badge(s.profit >= 0 ? "no azul" : "no vermelho", s.profit >= 0 ? "good" : "bad")}</h3>
    <div class="grid g3" style="gap:10px"><div><span class="mut">Lucro</span><br><b class="${s.profit >= 0 ? "pos" : "negv"}">${brl(s.profit)}</b></div><div><span class="mut">Faturamento</span><br><b>${brl(s.gross)}</b></div><div><span class="mut">Gasto</span><br><b>${brl(s.spend)}</b></div>
    <div><span class="mut">Vendas principais</span><br><b>${num(s.mainSales)}</b></div><div><span class="mut">CPA</span><br><b>${brl(s.cpa)}</b></div><div><span class="mut">Equilíbrio (CPA máx.)</span><br><b>${bes.get(o.id) ? brl(bes.get(o.id)) : "—"}</b></div></div>
    <p class="mut" style="font-size:12.5px;margin:10px 0 0">Produto: ${esc(o.product_keywords) || "—"} · Campanha: ${esc(o.campaign_keywords) || "—"} · ${(campMap.get(o.id) || new Set()).size} campanha(s) · custo ${o.product_cost_pct}% · imposto ${o.tax_pct}% · reembolso ${o.refund_pct}%</p>
    <form method="post" action="/ofertas/apagar" style="margin-top:10px"><input type="hidden" name="id" value="${o.id}"><button class="btn ghost sm" onclick="return confirm('Apagar a oferta ${esc(o.name)}?')">Apagar</button></form></div>`).join("");
  const form = `<div class="card"><h3>Nova oferta</h3><form class="f" method="post" action="/ofertas">
    <label>Nome<input name="name" required maxlength="80" placeholder="Cobre-leito"></label>
    <label>Palavras do produto (separe por vírgula)<input name="product_keywords" maxlength="300" placeholder="kit cobre leito, kit-, upsell-"></label>
    <label>Palavras da campanha no Meta<input name="campaign_keywords" maxlength="300" placeholder="cobre, gemini"></label>
    <label>Produto principal (conta como venda principal)<input name="main_keywords" maxlength="300" placeholder="kit cobre leito"></label>
    <div class="grid g3" style="gap:10px"><label>Custo produto + frete (%)<input name="product_cost_pct" type="number" step="0.1" min="0" max="100"></label>
    <label>Imposto (%)<input name="tax_pct" type="number" step="0.1" min="0" max="100"></label><label>Reembolso (%)<input name="refund_pct" type="number" step="0.1" min="0" max="100"></label></div>
    <button class="btn">Salvar oferta</button></form></div>`;
  const body = `${topbar(url, "Ofertas", period, offers, { offerFilter: false })}<div class="grid g2">${cards}${form}</div>`;
  return page(req, { title: "Ofertas", active: "ofertas", body, url });
}

// ---------------- Financeiro ----------------
export async function financeiro(req, env, url) {
  const { period, offers, f } = await base(env, url);
  const s = await summary(env, period, f, offers);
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
  <div class="grid g2" style="gap:10px"><label>Nome<input name="name" required maxlength="80" value="${esc(v.name || "")}" placeholder="Cobre-leito"></label>
  <label>ID do pixel da Meta<input name="pixel_id" required inputmode="numeric" value="${esc(v.pixel_id || "")}" placeholder="1559361762633748"></label></div>
  <label>Token da API de Conversões ${p ? "(deixe vazio para manter o atual)" : ""}<input name="token" type="password" autocomplete="new-password" placeholder="${p?.token_enc ? "•••••••• guardado" : "Gerenciador de Eventos › Configurações › Gerar token"}"></label>
  <div class="grid g2" style="gap:10px"><label>Oferta${sel("offer_id", [["", "Qualquer"], ...offers.map((o) => [o.id, esc(o.name)])], v.offer_id ?? "")}</label>
  <label>Produtos (vazio = qualquer)<input name="products" value="${esc(v.products || "")}" placeholder="cobre leito, travesseiro"></label></div>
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
  <form class="f" method="post" action="/tokens" style="margin-top:12px"><label>Nome<input name="name" required maxlength="60" placeholder="Bella Maison (Lovable)"></label><button class="btn">Criar credencial</button></form></div></div>`;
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

export async function config(req, env, url, created = null) {
  const { period, offers } = await base(env, url);
  const origin = url.origin;
  const aba = created ? "api" : (url.searchParams.get("aba") || "pixels");
  const tabs = [["pixels", "Pixels"], ["api", "Webhooks e API"], ["contas", "Contas de anúncio"], ["sessao", "Sessão"]];
  let inner;
  if (aba === "api") inner = await apiTab(env, origin, created);
  else if (aba === "contas") inner = await contasTab(env);
  else if (aba === "sessao") inner = `<div class="card"><h3>Sessão</h3><p class="mut" style="margin-top:0">Versão ${esc((await import("./ui.js")).VERSION)}</p><form method="post" action="/sair"><button class="btn ghost">Sair deste aparelho</button></form></div>`;
  else inner = await pixelsTab(env, origin, offers);
  const body = `${topbar(url, "Integrações", period, offers, { periods: false, offerFilter: false })}
  <div class="tabs2">${tabs.map(([k, l]) => `<a class="chip ${aba === k ? "on" : ""}" data-nav href="/config?aba=${k}">${l}</a>`).join("")}</div>${inner}`;
  return page(req, { title: "Integrações", active: "config", body, url });
}
