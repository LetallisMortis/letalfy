// Público: quem compra (idade, sexo, estado, posicionamento, horário e aparelho) e onde o dinheiro é desperdiçado.
import { esc, brl, num, pct, page, topbar, badge, hoursChart } from "./ui.js";
import { base } from "./pages.js";

const UF = {
  "acre": "AC", "alagoas": "AL", "amapa": "AP", "amazonas": "AM", "bahia": "BA", "ceara": "CE", "distrito federal": "DF", "federal district": "DF",
  "espirito santo": "ES", "goias": "GO", "maranhao": "MA", "mato grosso": "MT", "mato grosso do sul": "MS", "minas gerais": "MG", "para": "PA",
  "paraiba": "PB", "parana": "PR", "pernambuco": "PE", "piaui": "PI", "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS",
  "rondonia": "RO", "roraima": "RR", "santa catarina": "SC", "sao paulo": "SP", "sergipe": "SE", "tocantins": "TO",
};
const UF_NAME = Object.fromEntries(Object.entries({ AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
  PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina",
  SP: "São Paulo", SE: "Sergipe", TO: "Tocantins" }));
const toUF = (name) => {
  const k = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s*\((state|estado)\)\s*/, "").trim();
  return UF[k] || null;
};
const SEX = { female: "Mulheres", male: "Homens", unknown: "Não informado" };
const PLACE = {
  "instagram:feed": "Instagram · Feed", "instagram:instagram_reels": "Instagram · Reels", "instagram:instagram_stories": "Instagram · Stories",
  "instagram:instagram_explore": "Instagram · Explorar", "instagram:instagram_explore_grid_home": "Instagram · Explorar", "instagram:instagram_profile_feed": "Instagram · Perfil",
  "facebook:feed": "Facebook · Feed", "facebook:facebook_reels": "Facebook · Reels", "facebook:facebook_stories": "Facebook · Stories",
  "facebook:marketplace": "Facebook · Marketplace", "facebook:video_feeds": "Facebook · Vídeos", "facebook:right_hand_column": "Facebook · Coluna direita",
  "facebook:search": "Facebook · Pesquisa", "facebook:instream_video": "Facebook · Vídeo in-stream", "facebook:facebook_reels_overlay": "Facebook · Reels (sobreposição)",
  "messenger:messenger_inbox": "Messenger", "messenger:messenger_stories": "Messenger · Stories", "threads:threads_feed": "Threads",
};
const placeName = (p, pos) => PLACE[`${p}:${pos}`] || (p === "audience_network" ? "Audience Network (apps de fora)" : `${p} · ${String(pos).replace(/_/g, " ")}`);
const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Classifica cada fatia contra o custo por compra médio. */
function grade(rows, avgCpa) {
  for (const r of rows) {
    r.cpa = r.pur ? r.spend / r.pur : null;
    r.tone = "";
    if (!avgCpa) continue;
    if (r.pur >= 2 && r.cpa <= avgCpa * 0.8) r.tone = "good";
    else if (r.spend >= Math.max(avgCpa * 2, 3000) && (!r.pur || r.cpa >= avgCpa * 1.6)) r.tone = "bad";
  }
  return rows;
}

/** Barras "% do gasto" x "% das compras": compra mais do que gasta = público bom. */
function shareTable(title, rows, tot, note = "") {
  if (!rows.length) return `<div class="card"><h3>${title}</h3><div class="empty">Sem dados do Meta neste período.</div></div>`;
  const body = rows.map((r) => {
    const sS = tot.spend ? r.spend / tot.spend : 0, sP = tot.pur ? r.pur / tot.pur : 0;
    return `<div class="seg ${r.tone}"><div class="seg-h"><b>${esc(r.label)}</b>${r.tone === "good" ? badge("compra barato", "good") : r.tone === "bad" ? badge("gasta sem vender", "bad") : ""}
      <span class="mut">${brl(r.spend, false)} · ${num(r.pur)} compra(s) · CPA ${r.cpa ? brl(r.cpa) : "—"}</span></div>
      <div class="seg-b"><i class="sp" style="width:${Math.max(0.5, sS * 100)}%"></i><small>${pct(sS, 0)} do gasto</small></div>
      <div class="seg-b"><i class="pu" style="width:${Math.max(0.5, sP * 100)}%"></i><small>${pct(sP, 0)} das compras</small></div></div>`;
  }).join("");
  return `<div class="card"><h3>${title}</h3>${note ? `<p class="mut" style="margin:-4px 0 10px;font-size:13px">${note}</p>` : ""}<div class="segs">${body}</div></div>`;
}

export async function publico(req, env, url) {
  const { period, offers, f } = await base(env, url);
  const W = `${f.spend} AND date BETWEEN ?1 AND ?2`;
  const O = `o.status='approved' AND o.is_test=0 AND o.kind='main' AND ${f.orders.replace(/offer_id/g, "o.offer_id")} AND date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2`;
  const q = (sql) => env.DB.prepare(sql).bind(period.from, period.to);
  const [ag, rg, pl, tot, dow, hrs, dev, st, track, hp] = (await env.DB.batch([
    q(`SELECT k1 age, k2 sex, SUM(spend_cents) spend, SUM(purchases) pur, SUM(link_clicks) clk, SUM(impressions) imp FROM meta_breakdowns WHERE kind='age_gender' AND ${W} GROUP BY k1, k2`),
    q(`SELECT k1 region, SUM(spend_cents) spend, SUM(purchases) pur FROM meta_breakdowns WHERE kind='region' AND ${W} GROUP BY k1`),
    q(`SELECT k1 plat, k2 pos, SUM(spend_cents) spend, SUM(purchases) pur, SUM(link_clicks) clk, SUM(impressions) imp FROM meta_breakdowns WHERE kind='placement' AND ${W} GROUP BY k1, k2`),
    q(`SELECT COALESCE(SUM(spend_cents),0) spend, COALESCE(SUM(purchases),0) pur FROM meta_breakdowns WHERE kind='age_gender' AND ${W}`),
    q(`SELECT CAST(strftime('%w', o.created_at, '-3 hours') AS INTEGER) d, COUNT(*) n, SUM(o.gross_cents) v FROM orders o WHERE ${O} GROUP BY d`),
    q(`SELECT CAST(strftime('%H', o.created_at, '-3 hours') AS INTEGER) h, COUNT(*) n FROM orders o WHERE ${O} GROUP BY h`),
    q(`SELECT CASE WHEN v.ua LIKE '%iPhone%' OR v.ua LIKE '%iPad%' THEN 'iPhone' WHEN v.ua LIKE '%Android%' THEN 'Android'
         WHEN v.ua IS NULL THEN '?' ELSE 'Computador' END dev, COUNT(*) n, SUM(o.gross_cents) v
       FROM orders o LEFT JOIN visits v ON v.visitor_id=o.visitor_id WHERE ${O} GROUP BY dev`),
    q(`SELECT v.region uf, COUNT(*) n, SUM(o.gross_cents) val FROM orders o JOIN visits v ON v.visitor_id=o.visitor_id WHERE ${O} AND v.country='BR' AND v.region IS NOT NULL GROUP BY v.region`),
    q(`SELECT COUNT(*) n, SUM(o.visitor_id IS NOT NULL AND EXISTS (SELECT 1 FROM visits v WHERE v.visitor_id=o.visitor_id)) vis FROM orders o WHERE ${O}`),
    env.DB.prepare("SELECT ok, detail, at FROM health WHERE key='meta_publico'"),
  ])).map((r) => r.results);

  const T = { spend: tot[0].spend, pur: tot[0].pur };
  const avgCpa = T.pur ? T.spend / T.pur : null;

  // Idade e sexo
  const agRows = grade(ag.filter((r) => r.spend > 0 || r.pur > 0).map((r) => ({ label: `${SEX[r.sex] || r.sex} ${r.age === "65+" ? "65+" : r.age.replace("-", "–")}`, spend: r.spend, pur: r.pur, sex: r.sex, age: r.age })), avgCpa)
    .sort((a, b) => b.pur - a.pur || b.spend - a.spend).slice(0, 12);
  const bySex = {};
  for (const r of ag) { const k = SEX[r.sex] || r.sex; bySex[k] = bySex[k] || { label: k, spend: 0, pur: 0 }; bySex[k].spend += r.spend; bySex[k].pur += r.pur; }
  const sexRows = grade(Object.values(bySex).filter((r) => r.spend > 0), avgCpa).sort((a, b) => b.spend - a.spend);

  // Estados: Meta (gasto, compras) + vendas reais do Letalfy (pela visita)
  const states = {};
  for (const r of rg) { const uf = toUF(r.region); if (!uf) continue; states[uf] = states[uf] || { uf, spend: 0, pur: 0, sales: 0, val: 0 }; states[uf].spend += r.spend; states[uf].pur += r.pur; }
  for (const r of st) { const uf = String(r.uf).toUpperCase(); if (!UF_NAME[uf]) continue; states[uf] = states[uf] || { uf, spend: 0, pur: 0, sales: 0, val: 0 }; states[uf].sales += r.n; states[uf].val += r.val; }
  // Estado: conta a venda real do Letalfy quando houver (mais confiável que a compra registrada pelo Meta)
  const stRows = grade(Object.values(states).map((s) => ({ ...s, label: `${UF_NAME[s.uf]} (${s.uf})`, metaPur: s.pur, pur: Math.max(s.pur, s.sales) })), avgCpa).sort((a, b) => (b.sales + b.pur) - (a.sales + a.pur) || b.spend - a.spend);
  const salesTot = stRows.reduce((a, r) => a + r.sales, 0);

  // Posicionamento
  const plRows = grade(pl.filter((r) => r.spend > 0 || r.pur > 0).map((r) => ({ label: placeName(r.plat, r.pos), spend: r.spend, pur: r.pur, ctr: r.imp ? r.clk / r.imp : null })), avgCpa)
    .sort((a, b) => b.spend - a.spend);

  // Resumo em uma frase
  const best = (rows) => rows.filter((r) => r.pur >= 2).sort((a, b) => a.cpa - b.cpa)[0];
  const hours = Array.from({ length: 24 }, (_, i) => hrs.find((x) => x.h === i)?.n || 0);
  const totSales = hours.reduce((a, b) => a + b, 0);
  const win = (() => { let bi = 0, bv = -1; for (let i = 0; i < 24; i++) { const v = hours[i] + hours[(i + 1) % 24] + hours[(i + 2) % 24]; if (v > bv) { bv = v; bi = i; } } return bv > 0 ? [bi, bv] : null; })();
  const devs = dev.filter((d) => d.dev !== "?").sort((a, b) => b.n - a.n);
  const devTot = devs.reduce((a, d) => a + d.n, 0);
  const bA = best(agRows), bP = best(plRows), topUF = stRows.filter((r) => r.sales || r.pur).slice(0, 3);
  const who = [
    bA && `<b>${esc(bA.label)}</b> é quem compra mais barato (CPA ${brl(bA.cpa)})`,
    topUF.length && `os estados que mais compram são <b>${topUF.map((r) => r.uf).join(", ")}</b>`,
    bP && `o melhor lugar é <b>${esc(bP.label)}</b>`,
    win && totSales >= 5 && `${pct(win[1] / totSales, 0)} das vendas saem entre <b>${win[0]}h e ${(win[0] + 3) % 24}h</b>`,
    devs[0] && devTot >= 5 && `${pct(devs[0].n / devTot, 0)} compram pelo <b>${devs[0].dev}</b>`,
  ].filter(Boolean);
  const cut = [...agRows, ...plRows, ...stRows].filter((r) => r.tone === "bad").sort((a, b) => b.spend - a.spend).slice(0, 4);

  const health = hp[0];
  const head = !T.spend && !totSales
    ? `<div class="copilot"><span class="dot"></span><div><b>Ainda sem dados de público</b>O Meta é consultado de hora em hora. ${health ? (health.ok ? `Última leitura: ${esc(health.detail)}.` : `Último erro: ${esc(health.detail)}.`) : "A primeira leitura sai no próximo horário cheio, ou agora pelo botão abaixo."}
       <form method="post" action="/api/sync?dias=30&publico=1" style="margin-top:8px"><button class="btn sm">Buscar agora</button></form></div></div>`
    : `<div class="grid g2"><div class="card"><h3>Quem compra</h3>${who.length ? `<ul class="who">${who.map((w) => `<li>${w}</li>`).join("")}</ul>` : `<p class="mut">Precisa de mais compras para traçar o perfil (pelo menos 2 por fatia).</p>`}
         <p class="mut" style="font-size:12.5px;margin:10px 0 0">Idade, sexo e posicionamento vêm das compras que o Meta registrou. Estado, horário e aparelho vêm das vendas que chegaram no Letalfy.</p></div>
       <div class="card"><h3>Onde cortar</h3>${cut.length ? `<div class="list">${cut.map((r) => `<div class="it"><span>${esc(r.label)}</span><span class="mut">${brl(r.spend, false)} · ${r.pur ? `CPA ${brl(r.cpa)}` : "nenhuma compra"}</span></div>`).join("")}</div>
         <p class="mut" style="font-size:12.5px;margin:10px 0 0">Gastou mais de 2 vendas e não vendeu, ou vendeu muito acima do custo médio (${avgCpa ? brl(avgCpa) : "—"}). Exclua no conjunto ou deixe o Meta sem essa fatia.</p>`
         : `<p class="mut">Nada gastando à toa no período.</p>`}</div></div>`;

  const dowMax = Math.max(1, ...dow.map((d) => d.n));
  const dowCard = `<div class="card"><h3>Vendas por dia da semana</h3><div class="dow">${DOW.map((l, i) => { const d = dow.find((x) => x.d === i); const n = d?.n || 0;
    return `<div><i style="height:${Math.max(3, (n / dowMax) * 100)}%"></i><b>${num(n)}</b><span class="mut">${l}</span></div>`; }).join("")}</div></div>`;
  const devCard = `<div class="card"><h3>Aparelho de quem compra</h3>${devTot ? `<div class="list">${devs.map((d) => `<div class="it"><span>${esc(d.dev)}</span><span><b>${pct(d.n / devTot, 0)}</b> <span class="mut">· ${num(d.n)} venda(s) · ${brl(d.v)}</span></span></div>`).join("")}</div>`
    : `<div class="empty">Aparece quando as vendas vierem de quem passou pela página com o script do Letalfy.</div>`}</div>`;

  const stCard = !stRows.length ? `<div class="card"><h3>Estados</h3><div class="empty">Sem dados neste período.</div></div>`
    : `<div class="card"><h3>Estados</h3><div class="scroll"><table class="tbl"><thead><tr><th class="nm">Estado</th><th>Gasto</th><th>Compras (Meta)</th><th>CPA</th><th>Vendas reais</th><th>Faturamento</th><th>% das vendas</th></tr></thead><tbody>
      ${stRows.slice(0, 15).map((r) => `<tr><td class="nm"><b>${esc(r.label)}</b> ${r.tone === "good" ? badge("barato", "good") : r.tone === "bad" ? badge("caro", "bad") : ""}</td><td>${brl(r.spend, false)}</td><td>${num(r.metaPur)}</td><td>${r.cpa ? brl(r.cpa) : "—"}</td>
        <td>${num(r.sales)}</td><td>${brl(r.val)}</td><td>${salesTot ? pct(r.sales / salesTot, 0) : "—"}</td></tr>`).join("")}</tbody></table></div>
      ${track[0]?.n ? `<p class="mut" style="font-size:12.5px;margin:10px 0 0">${pct((track[0].vis || 0) / track[0].n, 0)} das vendas têm o estado (vieram de quem passou pela página com o script).</p>` : ""}</div>`;

  const body = `${topbar(url, "Público", period, offers)}
  ${head}
  <div class="grid g2 sec">${shareTable("Idade e sexo", agRows, T, "Barra azul: quanto do dinheiro foi para essa fatia. Barra verde: quanto das compras veio dela. Verde maior que azul = compra barato.")}
  <div style="display:grid;gap:14px;align-content:start">${shareTable("Sexo", sexRows, T)}${shareTable("Onde o anúncio apareceu", plRows, { spend: plRows.reduce((a, r) => a + r.spend, 0), pur: plRows.reduce((a, r) => a + r.pur, 0) })}</div></div>
  <div class="sec">${stCard}</div>
  <div class="grid g2 sec"><div class="card"><h3>Vendas por horário</h3>${hoursChart(hours)}</div>${dowCard}</div>
  <div class="sec">${devCard}</div>`;
  return page(req, { title: "Público", active: "publico", body, url });
}
