// Vendas, Ofertas (produtos, order bumps e upsells descobertos sozinhos) e Otimizar (sugestões).
import { esc, brl, num, pct, page, topbar, badge } from "./ui.js";
import { summary, offerFilters, entities, conversions, breakevens } from "./data.js";
import { base, buildSuggestions, suggestionCard, convCard, ROLE, roleTag, STATUS, METHOD, ATTR, fmtDT } from "./pages.js";

const utmName = (v) => (v ? String(v).split("|")[0].replace(/\+/g, " ").trim() : null);
const chips = (items) => items.map((i) => `<span class="pchip r-${i.role}" title="${esc(ROLE[i.role]?.[0] || "")}">${i.qty > 1 ? `${i.qty}× ` : ""}${esc(i.name)}</span>`).join("");
const keepQs = (url, extra) => { const u = new URLSearchParams(url.search); for (const [k, v] of Object.entries(extra)) { if (v === "" || v == null) u.delete(k); else u.set(k, v); } return `${url.pathname}?${u}`; };

// ---------------- Vendas ----------------
export async function vendas(req, env, url) {
  const { period, offers, f } = await base(env, url);
  const sp = url.searchParams;
  const status = ["approved", "pending", "refused", "refunded", "chargeback"].includes(sp.get("status")) ? sp.get("status") : "";
  const tipo = ["main", "upsell"].includes(sp.get("tipo")) ? sp.get("tipo") : "";
  const origem = ["com", "sem"].includes(sp.get("origem")) ? sp.get("origem") : "";
  const q = (sp.get("q") || "").trim().slice(0, 80);
  const pg = Math.max(1, Number(sp.get("pg")) || 1), per = 50;
  const where = [`o.is_test=0`, f.orders.replace(/offer_id/g, "o.offer_id"), `date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2`];
  if (status) where.push(`o.status='${status}'`);
  if (tipo) where.push(`o.kind='${tipo}'`);
  if (origem === "com") where.push("o.ad_id IS NOT NULL"); else if (origem === "sem") where.push("o.ad_id IS NULL");
  if (q) where.push(`(o.utm_campaign LIKE ?3 OR o.utm_medium LIKE ?3 OR o.utm_content LIKE ?3 OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.name LIKE ?3))`);
  const W = where.join(" AND ");
  const binds = [period.from, period.to, ...(q ? [`%${q}%`] : [])];
  const [rows, tot, ents] = await Promise.all([
    env.DB.prepare(`SELECT o.*, (SELECT json_group_array(json_object('name', i.name, 'role', i.role, 'qty', i.qty, 'price', i.price_cents)) FROM order_items i WHERE i.order_id=o.id) items,
        (SELECT name FROM offers WHERE id=o.offer_id) offer_name
      FROM orders o WHERE ${W} ORDER BY o.created_at DESC LIMIT ${per} OFFSET ${(pg - 1) * per}`).bind(...binds).all(),
    env.DB.prepare(`SELECT COUNT(*) n, SUM(o.status='approved') paid, SUM(o.status='pending') pend, COALESCE(SUM(CASE WHEN o.status='approved' THEN o.gross_cents END),0) v,
        SUM(o.ad_id IS NOT NULL) tracked FROM orders o WHERE ${W}`).bind(...binds).first(),
    entities(env),
  ]);
  const nm = (id, utm) => ents.get(id)?.name || utmName(utm) || null;
  const origin = (o) => {
    const parts = [nm(o.campaign_id, o.utm_campaign), nm(o.adset_id, o.utm_medium), nm(o.ad_id, o.utm_content)].filter(Boolean);
    if (!parts.length) return `<span class="mut">${o.utm_source ? esc(o.utm_source) : "Sem origem"}</span>`;
    return `<span class="path">${parts.map(esc).join(' <i>›</i> ')}</span>${o.attribution && o.attribution !== "direct" ? ` <small class="mut">(${esc(ATTR[o.attribution] || "")})</small>` : ""}`;
  };
  const sel = (name, opts, cur) => `<select class="sel" name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const hidden = ["p", "de", "ate", "o"].map((k) => (sp.get(k) ? `<input type="hidden" name="${k}" value="${esc(sp.get(k))}">` : "")).join("");
  const list = rows.results.map((o) => {
    let items = []; try { items = JSON.parse(o.items || "[]").filter((i) => i.price > 0 || i.role === "gift"); } catch {}
    return `<div class="sale"><div class="s-top"><div class="pchips">${chips(items) || "<b>Pedido</b>"}</div><div class="s-val"><b>${brl(o.gross_cents)}</b>${badge(...(STATUS[o.status] || [o.status]))}</div></div>
      <div class="s-mid">${origin(o)}</div>
      <div class="s-bot mut">${fmtDT(o.created_at)} · ${METHOD[o.method] || "—"}${o.kind === "upsell" ? " · pedido de upsell" : ""}${o.offer_name ? ` · ${esc(o.offer_name)}` : ""}</div></div>`;
  }).join("");
  const pages = Math.ceil((tot.n || 0) / per);
  const body = `${topbar(url, "Vendas", period, offers)}
  <div class="grid g4"><div class="card kpi"><div class="l">Pedidos</div><div class="v">${num(tot.n || 0)}</div></div>
    <div class="card kpi"><div class="l">Pagos</div><div class="v">${num(tot.paid || 0)}</div><div class="mut" style="font-size:13px">${brl(tot.v)}</div></div>
    <div class="card kpi"><div class="l">Pendentes</div><div class="v">${num(tot.pend || 0)}</div></div>
    <div class="card kpi"><div class="l">Com anúncio de origem</div><div class="v">${tot.n ? pct((tot.tracked || 0) / tot.n, 0) : "—"}</div></div></div>
  <form data-auto action="/vendas" class="filters sec">${hidden}
    <label>Status${sel("status", [["", "Todos"], ["approved", "Pagos"], ["pending", "Pendentes"], ["refused", "Recusados"], ["refunded", "Reembolsados"]], status)}</label>
    <label>Tipo${sel("tipo", [["", "Todos"], ["main", "Venda principal"], ["upsell", "Pedido de upsell"]], tipo)}</label>
    <label>Origem${sel("origem", [["", "Todas"], ["com", "Com anúncio"], ["sem", "Sem origem"]], origem)}</label>
    <label>Buscar<input class="sel" name="q" value="${esc(q)}" placeholder="produto, campanha ou anúncio"></label></form>
  <div class="legend" style="margin:0 0 10px">${["main", "bump", "upsell", "gift"].map((r) => `<span><i class="r-${r}"></i>${ROLE[r][0]}</span>`).join("")}</div>
  <div class="sales">${list || `<div class="card empty">Nenhuma venda com esses filtros.</div>`}</div>
  ${pages > 1 ? `<div class="pager">${pg > 1 ? `<a class="btn ghost sm" data-nav href="${keepQs(url, { pg: pg - 1 })}">← Anteriores</a>` : "<span></span>"}<span class="mut">Página ${pg} de ${pages}</span>${pg < pages ? `<a class="btn ghost sm" data-nav href="${keepQs(url, { pg: pg + 1 })}">Próximas →</a>` : "<span></span>"}</div>` : ""}`;
  return page(req, { title: "Vendas", active: "vendas", body, url });
}

// ---------------- Ofertas e produtos ----------------
export async function ofertasPage(req, env, url) {
  const { period, offers, campMap } = await base(env, url);
  const bes = await breakevens(env, offers);
  const { results: prods } = await env.DB.prepare(`SELECT p.*,
      (SELECT COUNT(DISTINCT i.order_id) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_key=p.key AND o.status='approved' AND o.is_test=0 AND date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2) sold,
      (SELECT COALESCE(SUM(i.price_cents*i.qty),0) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_key=p.key AND o.status='approved' AND o.is_test=0 AND date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2) rev,
      (SELECT i.role FROM order_items i WHERE i.product_key=p.key GROUP BY i.role ORDER BY COUNT(*) DESC LIMIT 1) usual,
      (SELECT o.offer_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_key=p.key GROUP BY o.offer_id ORDER BY COUNT(*) DESC LIMIT 1) in_offer
    FROM products p ORDER BY p.last_seen DESC`).bind(period.from, period.to).all();

  const cards = await Promise.all(offers.map(async (o) => {
    const f = offerFilters(o.id, campMap);
    const [s, conv] = await Promise.all([summary(env, period, f), conversions(env, period, f)]);
    const mine = prods.filter((p) => (p.offer_id || p.in_offer) === o.id).sort((a, b) => ({ main: 0, bump: 1, upsell: 2, gift: 3 }[a.usual || a.role] - { main: 0, bump: 1, upsell: 2, gift: 3 }[b.usual || b.role]) || b.rev - a.rev);
    const rateOf = (p) => {
      const r = p.usual || p.role;
      if (r === "bump") return conv.bumps.find((b) => b.k === p.key)?.rate ?? null;
      if (r === "upsell") return conv.ups.find((u) => u.k === p.key)?.rate ?? null;
      return null;
    };
    const rows = mine.map((p, i) => {
      const fid = `pf${o.id}_${i}`, r = p.role_locked ? p.role : "auto", rate = rateOf(p);
      return `<tr><td class="nm"><b>${esc(p.name)}</b><br>${roleTag(p.usual || p.role)}${p.role_locked ? ' <small class="mut">escolhido por você</small>' : ""}</td>
        <td>${p.last_price_cents ? brl(p.last_price_cents) : "—"}</td><td>${num(p.sold)}</td><td>${brl(p.rev)}</td>
        <td>${rate == null ? "—" : `<b>${pct(rate, 1)}</b><br><small class="mut">dos compradores</small>`}</td>
        <td><select name="role" form="${fid}" class="sel"><option value="auto" ${r === "auto" ? "selected" : ""}>Automático</option>${Object.entries(ROLE).map(([k, [l]]) => `<option value="${k}" ${r === k ? "selected" : ""}>${l}</option>`).join("")}</select></td>
        <td><input class="sel" style="width:96px" name="cost" form="${fid}" inputmode="decimal" placeholder="R$" value="${p.cost_cents != null ? (p.cost_cents / 100).toFixed(2).replace(".", ",") : ""}"></td>
        <td><select name="offer_id" form="${fid}" class="sel">${offers.map((x) => `<option value="${x.id}" ${x.id === o.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></td>
        <td><form id="${fid}" method="post" action="/produtos"><input type="hidden" name="key" value="${esc(p.key)}"><button class="btn sm">Salvar</button></form></td></tr>`;
    }).join("");
    const be = bes.get(o.id);
    const pix = conv.gateway.find((g) => g.method === "pix");
    return `<div class="card offer"><div class="offer-h"><div><h2>${esc(o.name)}</h2><small class="mut">${o.platform ? `Loja/checkout "${esc(o.platform)}"` : "Oferta manual"}${o.hosts ? ` · ${esc(o.hosts)}` : ""} · ${(campMap.get(o.id) || new Set()).size} campanha(s) ligada(s)</small></div>
      ${badge(s.profit >= 0 ? `Lucro ${brl(s.profit)}` : `Prejuízo ${brl(s.profit)}`, s.profit >= 0 ? "good" : "bad")}</div>
      <div class="ostats"><div><span class="mut">Vendas</span><b>${num(s.mainSales)}</b></div><div><span class="mut">Faturamento</span><b>${brl(s.gross)}</b></div><div><span class="mut">Gasto</span><b>${brl(s.spend)}</b></div>
        <div><span class="mut">CPA</span><b>${brl(s.cpa)}</b></div><div><span class="mut">CPA máximo</span><b>${be ? brl(be) : "—"}</b></div><div><span class="mut">Ticket</span><b>${brl(s.ticket)}</b></div>
        <div><span class="mut">Pix pago</span><b>${pix?.rate != null ? pct(pix.rate, 0) : "—"}</b></div><div><span class="mut">Levam bump</span><b>${conv.bumpRate != null ? pct(conv.bumpRate, 0) : "—"}</b></div><div><span class="mut">Aceitam upsell</span><b>${conv.upsellRate != null ? pct(conv.upsellRate, 0) : "—"}</b></div></div>
      ${mine.length ? `<div class="scroll" style="margin-top:12px"><table class="tbl ptbl"><thead><tr><th class="nm">Produto</th><th>Preço</th><th>Pedidos</th><th>Faturamento</th><th>Conversão</th><th>Papel</th><th>Custo/un.</th><th>Oferta</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="mut">Os produtos aparecem aqui sozinhos na primeira venda.</p>`}
      <details style="margin-top:12px"><summary class="btn ghost sm" style="display:inline-flex">Ajustes da oferta</summary>
        <form class="f" method="post" action="/ofertas/editar" style="margin-top:12px"><input type="hidden" name="id" value="${o.id}">
        <div class="grid g3" style="gap:10px"><label>Nome<input name="name" maxlength="80" value="${esc(o.name)}"></label>
        <label>Imposto (%) <small>vazio = o padrão de Integrações</small><input name="tax_pct" inputmode="decimal" value="${o.tax_pct || ""}"></label>
        <label>Palavras das campanhas <small>opcional</small><input name="campaign_keywords" value="${esc(o.campaign_keywords || "")}" placeholder="ligar campanhas que ainda não venderam"></label></div>
        <button class="btn sm">Salvar</button></form></details></div>`;
  }));
  const body = `${topbar(url, "Ofertas e produtos", period, offers, { offerFilter: false })}
  <p class="mut" style="margin-top:0">Cada loja ou checkout que manda vendas vira uma oferta sozinha. Os produtos entram na primeira venda e o painel descobre sozinho o que é principal, order bump e upsell. Se errar, escolha o papel certo e ele passa a valer para as vendas antigas também. Preencha o custo por unidade para o lucro sair certo.</p>
  ${cards.join("") || `<div class="card empty">Nenhuma oferta ainda. Ligue um checkout em Integrações › Webhooks e API e a oferta aparece na primeira venda.</div>`}`;
  return page(req, { title: "Ofertas", active: "ofertas", body, url });
}

// ---------------- Otimizar ----------------
export async function otimizar(req, env, url) {
  const { period, offers, f, campMap } = await base(env, url);
  const cur = await summary(env, period, f);
  const { conv, list } = await buildSuggestions(env, period, f, offers, campMap, cur);
  const areas = ["Criativo", "Página", "Checkout", "Gateway", "Order bump", "Upsell", "Escala"];
  const groups = areas.map((a) => [a, list.filter((s) => s.area === a)]).filter(([, l]) => l.length);
  const body = `${topbar(url, "Otimizar", period, offers)}
  <p class="mut" style="margin-top:0">O que mexer agora, olhando anúncios, página, checkout, order bump e upsell. Cada sugestão mostra o número que a motivou.</p>
  <div class="grid g2">${convCard(conv)}<div class="card"><h3>Resumo</h3><div class="list">${areas.map((a) => { const n = list.filter((s) => s.area === a).length; return `<div class="it"><span>${a}</span>${n ? badge(`${n} sugestão(ões)`, list.some((s) => s.area === a && s.tone === "bad") ? "bad" : "warn") : badge("ok", "good")}</div>`; }).join("")}</div></div></div>
  ${groups.map(([a, l]) => `<h3 class="sech">${a}</h3><div class="sugs">${l.map(suggestionCard).join("")}</div>`).join("") || `<div class="card empty sec">Nada para mexer agora com os dados deste período. As sugestões aparecem quando houver gasto e vendas suficientes.</div>`}`;
  return page(req, { title: "Otimizar", active: "otimizar", body, url });
}
