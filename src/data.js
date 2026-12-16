// Períodos, filtros e consultas do painel.
const DAY = 86400000;
const OFF = -180; // Brasília

const ymd = (d) => new Date(d.getTime() + OFF * 60000).toISOString().slice(0, 10);
const addDays = (s, n) => new Date(Date.parse(s + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY) + 1;

export const PERIODS = [
  ["hoje", "Hoje"], ["ontem", "Ontem"], ["7d", "7 dias"], ["30d", "30 dias"],
  ["mes", "Este mês"], ["mespassado", "Mês passado"], ["tudo", "Tudo"],
];

/** Lê ?p=, ?de=, ?ate= e devolve o intervalo e o intervalo anterior do mesmo tamanho. */
export function parsePeriod(url) {
  const p = url.searchParams.get("p") || "hoje";
  const today = ymd(new Date());
  let from = today, to = today;
  const de = url.searchParams.get("de"), ate = url.searchParams.get("ate");
  if (p === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(de || "") && /^\d{4}-\d{2}-\d{2}$/.test(ate || "")) { from = de <= ate ? de : ate; to = de <= ate ? ate : de; }
  else if (p === "ontem") from = to = addDays(today, -1);
  else if (p === "7d") from = addDays(today, -6);
  else if (p === "30d") from = addDays(today, -29);
  else if (p === "mes") from = today.slice(0, 8) + "01";
  else if (p === "mespassado") { const first = today.slice(0, 8) + "01"; to = addDays(first, -1); from = to.slice(0, 8) + "01"; }
  else if (p === "tudo") from = "2020-01-01";
  const len = daysBetween(from, to);
  return { key: url.searchParams.has("de") && p === "custom" ? "custom" : p, from, to, len, prevFrom: addDays(from, -len), prevTo: addDays(from, -1), today };
}

export const dateList = (from, to) => { const out = []; for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d); return out; };

const kw = (s) => String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

/**
 * Campanhas de cada oferta, sem configurar nada: as que já trouxeram pedidos da oferta, as que levaram visitas
 * para o domínio da página da oferta e, se preenchido, as que têm a palavra-chave no nome.
 */
export async function offerCampaigns(env, offers) {
  const [camps, byOrders, byVisits] = await env.DB.batch([
    env.DB.prepare("SELECT id, name FROM meta_entities WHERE level='campaign'"),
    env.DB.prepare("SELECT DISTINCT offer_id, campaign_id FROM orders WHERE campaign_id IS NOT NULL AND offer_id IS NOT NULL"),
    env.DB.prepare("SELECT DISTINCT host, campaign_id FROM visits WHERE campaign_id IS NOT NULL AND host IS NOT NULL"),
  ]);
  const map = new Map();
  for (const o of offers) {
    const set = new Set(byOrders.results.filter((r) => r.offer_id === o.id).map((r) => r.campaign_id));
    const hosts = kw(o.hosts);
    for (const v of byVisits.results) if (hosts.includes(String(v.host).toLowerCase())) set.add(v.campaign_id);
    const words = kw(o.campaign_keywords);
    if (words.length) for (const c of camps.results) if (words.some((w) => (c.name || "").toLowerCase().includes(w))) set.add(c.id);
    map.set(o.id, set);
  }
  return map;
}

const inList = (ids) => (ids.length ? `(${ids.map((i) => `'${String(i).replace(/[^0-9]/g, "")}'`).join(",")})` : "('')");

/** Filtro SQL de gasto e de pedidos para a oferta escolhida (ou todas). */
export function offerFilters(offerId, campMap) {
  if (!offerId) return { spend: "1=1", orders: "1=1" };
  const ids = [...(campMap.get(offerId) || [])];
  return { spend: `campaign_id IN ${inList(ids)}`, orders: `offer_id=${Number(offerId)}` };
}

const LOCAL_DATE = "date(created_at,'-3 hours')";

/** Números do período: vendas, gasto, lucro e o funil. */
export async function summary(env, range, f) {
  const [o, s, pend] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) n, SUM(kind='main') main, COALESCE(SUM(gross_cents),0) gross, COALESCE(SUM(net_cents),0) net,
        COALESCE(SUM(fee_est_cents),0) fee, COALESCE(SUM(cost_cents),0) product, COALESCE(SUM(tax_cents),0) tax, COALESCE(SUM(margin_cents),0) margin
      FROM orders WHERE status='approved' AND is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ? AND ?`).bind(range.from, range.to),
    env.DB.prepare(`SELECT COALESCE(SUM(spend_cents),0) spend, COALESCE(SUM(link_clicks),0) clicks, COALESCE(SUM(lpv),0) lpv, COALESCE(SUM(ic),0) ic, COALESCE(SUM(impressions),0) imp
      FROM meta_insights WHERE ${f.spend} AND date BETWEEN ? AND ?`).bind(range.from, range.to),
    env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(gross_cents),0) v, (SELECT COUNT(*) FROM orders WHERE is_test=0 AND kind='main' AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ?1 AND ?2) total,
      (SELECT COUNT(*) FROM orders WHERE status IN ('refunded','chargeback') AND is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ?1 AND ?2) refunded
      FROM orders WHERE status='pending' AND is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ?1 AND ?2`).bind(range.from, range.to),
  ]);
  const r = o.results[0], m = s.results[0], p = pend.results[0];
  const profit = r.margin - m.spend;
  return {
    sales: r.n, mainSales: r.main || 0, gross: r.gross, net: r.net, fee: r.fee, product: r.product, tax: r.tax,
    spend: m.spend, clicks: m.clicks, lpv: m.lpv, ic: m.ic, imp: m.imp,
    pending: p.n, pendingValue: p.v, created: p.total, refunded: p.refunded,
    profit,
    roas: m.spend ? r.gross / m.spend : null,
    roi: m.spend ? profit / m.spend : null,
    cpa: r.main ? m.spend / r.main : null,
    ticket: r.main ? r.gross / r.main : null,
    approval: p.total ? (r.main || 0) / p.total : null,
    checkoutRate: m.ic ? (r.main || 0) / m.ic : null,
  };
}

/**
 * Conversões: gateway (pedido gerado → pago, por forma de pagamento), order bump e upsell (geral e por produto).
 * Bump: % dos pedidos principais pagos que levaram o bump. Upsell: % dos compradores que aceitaram o upsell.
 */
export async function conversions(env, range, f) {
  const of = f.orders.replace(/offer_id/g, "o.offer_id");
  const [gw, base, bumps, ups, mix] = await env.DB.batch([
    env.DB.prepare(`SELECT method, COUNT(*) n, SUM(status='approved') ok, SUM(status='pending') pend, SUM(status='refused') refused
      FROM orders WHERE is_test=0 AND kind='main' AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ? AND ? GROUP BY method`).bind(range.from, range.to),
    env.DB.prepare(`SELECT COUNT(*) buyers, (SELECT COUNT(DISTINCT o.id) FROM orders o JOIN order_items i ON i.order_id=o.id
        WHERE o.status='approved' AND o.is_test=0 AND o.kind='main' AND i.role='bump' AND ${of} AND date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2) withBump,
      (SELECT COUNT(*) FROM orders o WHERE o.status='approved' AND o.is_test=0 AND o.kind='upsell' AND ${of} AND date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2) upsells,
      (SELECT COUNT(DISTINCT o.parent_id) FROM orders o WHERE o.status='approved' AND o.is_test=0 AND o.kind='upsell' AND o.parent_id IS NOT NULL AND ${of} AND date(o.created_at,'-3 hours') BETWEEN ?1 AND ?2) upBuyers
      FROM orders WHERE status='approved' AND is_test=0 AND kind='main' AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ?1 AND ?2`).bind(range.from, range.to),
    env.DB.prepare(`SELECT i.product_key k, i.name, o.offer_id, COUNT(DISTINCT o.id) n, SUM(i.price_cents*i.qty) v
      FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.role='bump' AND o.status='approved' AND o.is_test=0 AND ${of}
      AND date(o.created_at,'-3 hours') BETWEEN ? AND ? GROUP BY i.product_key ORDER BY n DESC LIMIT 20`).bind(range.from, range.to),
    env.DB.prepare(`SELECT i.product_key k, i.name, o.offer_id, COUNT(DISTINCT o.id) n, SUM(i.price_cents*i.qty) v,
      SUM(o.status='approved') ok, COUNT(*) total
      FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.role='upsell' AND o.is_test=0 AND ${of}
      AND date(o.created_at,'-3 hours') BETWEEN ? AND ? GROUP BY i.product_key ORDER BY n DESC LIMIT 20`).bind(range.from, range.to),
    env.DB.prepare(`SELECT i.role, SUM(i.price_cents*i.qty) v, COUNT(*) n FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE o.status='approved' AND o.is_test=0 AND ${of} AND date(o.created_at,'-3 hours') BETWEEN ? AND ? GROUP BY i.role`).bind(range.from, range.to),
  ]);
  const b = base.results[0] || {};
  // compradores por oferta, para a taxa de cada bump/upsell ser sobre os pedidos da oferta dele
  const { results: perOffer } = await env.DB.prepare(`SELECT offer_id, COUNT(*) n FROM orders WHERE status='approved' AND is_test=0 AND kind='main'
    AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ? AND ? GROUP BY offer_id`).bind(range.from, range.to).all();
  const buyersOf = (id) => perOffer.find((x) => x.offer_id === id)?.n || 0;
  return {
    gateway: gw.results.map((g) => ({ ...g, rate: g.n ? g.ok / g.n : null })),
    buyers: b.buyers || 0,
    bumpRate: b.buyers ? (b.withBump || 0) / b.buyers : null,
    upsellRate: b.buyers ? (b.upBuyers || 0) / b.buyers : null,
    upsells: b.upsells || 0,
    bumps: bumps.results.map((x) => ({ ...x, rate: buyersOf(x.offer_id) ? x.n / buyersOf(x.offer_id) : null, base: buyersOf(x.offer_id) })),
    ups: ups.results.map((x) => ({ ...x, rate: buyersOf(x.offer_id) ? x.ok / buyersOf(x.offer_id) : null, base: buyersOf(x.offer_id) })),
    mix: Object.fromEntries(mix.results.map((x) => [x.role, x.v || 0])),
  };
}

/** Série diária (para mini gráficos e o gráfico do período). */
export async function daily(env, range, f) {
  const [o, s] = await env.DB.batch([
    env.DB.prepare(`SELECT ${LOCAL_DATE} d, COUNT(*) n, SUM(gross_cents) gross, SUM(margin_cents) net FROM orders
      WHERE status='approved' AND is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ? AND ? GROUP BY d`).bind(range.from, range.to),
    env.DB.prepare(`SELECT date d, SUM(spend_cents) spend, SUM(ic) ic FROM meta_insights WHERE ${f.spend} AND date BETWEEN ? AND ? GROUP BY d`).bind(range.from, range.to),
  ]);
  const om = new Map(o.results.map((x) => [x.d, x])), sm = new Map(s.results.map((x) => [x.d, x]));
  const from = range.from < "2020-01-02" ? (o.results.concat(s.results).map((x) => x.d).sort()[0] || range.to) : range.from;
  return dateList(from, range.to).map((d) => {
    const a = om.get(d) || {}, b = sm.get(d) || {};
    return { d, sales: a.n || 0, gross: a.gross || 0, net: a.net || 0, spend: b.spend || 0, profit: (a.net || 0) - (b.spend || 0) };
  });
}

/** Vendas por hora, forma de pagamento e produto. */
export async function breakdowns(env, range, f) {
  const [h, m, p] = await env.DB.batch([
    env.DB.prepare(`SELECT CAST(strftime('%H', created_at, '-3 hours') AS INTEGER) h, COUNT(*) n FROM orders WHERE status='approved' AND is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ? AND ? GROUP BY h`).bind(range.from, range.to),
    env.DB.prepare(`SELECT method, COUNT(*) n, SUM(status='approved') ok, SUM(CASE WHEN status='approved' THEN gross_cents END) v FROM orders WHERE is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ? AND ? GROUP BY method`).bind(range.from, range.to),
    env.DB.prepare(`SELECT i.name, i.role, SUM(i.qty) n, SUM(i.price_cents*i.qty) v FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE o.status='approved' AND o.is_test=0 AND ${f.orders.replace("offer_id", "o.offer_id")} AND date(o.created_at,'-3 hours') BETWEEN ? AND ? AND i.price_cents > 0 GROUP BY i.name, i.role ORDER BY v DESC LIMIT 8`).bind(range.from, range.to),
  ]);
  const hours = Array.from({ length: 24 }, (_, i) => h.results.find((x) => x.h === i)?.n || 0);
  return { hours, methods: m.results, products: p.results };
}

/** Números por anúncio (gasto do Meta + vendas atribuídas). */
export async function adRows(env, range, f) {
  const { results } = await env.DB.prepare(`
    WITH s AS (SELECT ad_id, MAX(account_id) account_id, MAX(adset_id) adset_id, MAX(campaign_id) campaign_id, SUM(spend_cents) spend, SUM(impressions) imp, SUM(link_clicks) clicks, SUM(lpv) lpv, SUM(ic) ic,
                 SUM(v3s) v3s, SUM(vthru) vthru, SUM(vp25) vp25, SUM(vp50) vp50, SUM(vp75) vp75, SUM(vp100) vp100
               FROM meta_insights WHERE ${f.spend} AND date BETWEEN ?1 AND ?2 GROUP BY ad_id),
         v AS (SELECT ad_id, MAX(adset_id) adset_id, MAX(campaign_id) campaign_id, MAX(utm_campaign) u_c, MAX(utm_medium) u_s, MAX(utm_content) u_a,
                 SUM(status='approved' AND kind='main') sales, SUM(status='approved') allsales, SUM(status='pending') pend, SUM(status='refused') refused,
                 SUM(CASE WHEN status='approved' THEN gross_cents ELSE 0 END) gross, SUM(CASE WHEN status='approved' THEN margin_cents ELSE 0 END) net,
                 SUM(CASE WHEN status='pending' THEN gross_cents ELSE 0 END) pendv
               FROM orders WHERE ad_id IS NOT NULL AND is_test=0 AND ${f.orders} AND ${LOCAL_DATE} BETWEEN ?1 AND ?2 GROUP BY ad_id),
         ids AS (SELECT ad_id FROM s UNION SELECT ad_id FROM v)
    SELECT ids.ad_id, COALESCE(s.adset_id, e.adset_id, v.adset_id) adset_id, COALESCE(s.campaign_id, e.campaign_id, v.campaign_id) campaign_id,
      COALESCE(s.account_id, e.account_id) account_id,
      COALESCE(s.spend,0) spend, COALESCE(s.imp,0) imp, COALESCE(s.clicks,0) clicks, COALESCE(s.lpv,0) lpv, COALESCE(s.ic,0) ic,
      COALESCE(s.v3s,0) v3s, COALESCE(s.vthru,0) vthru, COALESCE(s.vp25,0) vp25, COALESCE(s.vp50,0) vp50, COALESCE(s.vp75,0) vp75, COALESCE(s.vp100,0) vp100,
      COALESCE(v.sales,0) sales, COALESCE(v.allsales,0) allsales, COALESCE(v.pend,0) pend, COALESCE(v.refused,0) refused,
      COALESCE(v.gross,0) gross, COALESCE(v.net,0) net, COALESCE(v.pendv,0) pendv, v.u_c, v.u_s, v.u_a,
      e.name, e.effective_status status, e.thumb, e.creative_id
    FROM ids LEFT JOIN s ON s.ad_id=ids.ad_id LEFT JOIN v ON v.ad_id=ids.ad_id LEFT JOIN meta_entities e ON e.id=ids.ad_id`).bind(range.from, range.to).all();
  return results;
}

/** Última mudança de orçamento ou status de cada campanha/conjunto (para a coluna "Últ. atualização"). */
export async function lastChanges(env) {
  const { results } = await env.DB.prepare(`
    SELECT entity_id, at, daily_budget_cents b, status, LAG(daily_budget_cents) OVER w pb, LAG(status) OVER w ps,
      ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY at DESC) rn
    FROM budget_history WINDOW w AS (PARTITION BY entity_id ORDER BY at)`).all();
  return new Map(results.filter((r) => r.rn === 1 && (r.pb != null || r.ps != null)).map((r) => [r.entity_id, r]));
}

export async function entities(env) {
  const { results } = await env.DB.prepare("SELECT id, level, name, effective_status status, daily_budget_cents budget, campaign_id, adset_id FROM meta_entities").all();
  return new Map(results.map((e) => [e.id, e]));
}

/** CTR dos últimos 3 dias contra os 11 dias anteriores, por anúncio (criativo cansando). */
export async function fatigue(env, today) {
  const { results } = await env.DB.prepare(`
    SELECT ad_id,
      SUM(CASE WHEN date > ?1 THEN link_clicks END)*1.0 / NULLIF(SUM(CASE WHEN date > ?1 THEN impressions END),0) ctr3,
      SUM(CASE WHEN date <= ?1 THEN link_clicks END)*1.0 / NULLIF(SUM(CASE WHEN date <= ?1 THEN impressions END),0) ctr11,
      SUM(CASE WHEN date > ?1 THEN impressions END) imp3, SUM(CASE WHEN date <= ?1 THEN impressions END) imp11
    FROM meta_insights WHERE date > ?2 GROUP BY ad_id`).bind(addDays(today, -3), addDays(today, -14)).all();
  return new Map(results.filter((r) => r.imp3 >= 1000 && r.imp11 >= 3000 && r.ctr11 && r.ctr3 < r.ctr11 * 0.7).map((r) => [r.ad_id, r]));
}

/**
 * Ponto de equilíbrio por oferta: quanto sobra de cada venda principal (contando bump, upsell, taxas, imposto,
 * custo do produto e reembolso). É o CPA máximo para não ter prejuízo.
 */
export async function breakevens(env, offers) {
  const { results } = await env.DB.prepare(`SELECT offer_id, SUM(kind='main') main, SUM(margin_cents) margin FROM orders
    WHERE status='approved' AND is_test=0 AND created_at >= ? AND offer_id IS NOT NULL GROUP BY offer_id`).bind(new Date(Date.now() - 30 * DAY).toISOString()).all();
  const map = new Map();
  for (const o of offers) {
    const r = results.find((x) => x.offer_id === o.id);
    map.set(o.id, r && r.main ? Math.max(0, Math.round(r.margin / r.main)) : null);
  }
  return map;
}

/** Veredito automático comparando o custo por venda com o ponto de equilíbrio. */
export function verdict(row, be) {
  const { spend, sales, pend = 0 } = row;
  if (!be) {
    if (!spend) return ["Sem gasto", "muted"];
    if (row.profit > 0 && sales >= 2) return ["Manter", "ok"];
    if (sales === 0 && spend > 3000) return ["Atenção", "warn"];
    return ["Cedo para julgar", "muted"];
  }
  if (sales === 0) {
    if (spend < be * 0.8 || (pend > 0 && spend < be * 1.5)) return ["Cedo para julgar", "muted"];
    return spend < be * 1.5 ? ["Atenção", "warn"] : ["Pausar", "bad"];
  }
  const cpa = spend / sales;
  if (sales >= 3 && cpa <= be * 0.7) return ["Escalar", "good"];
  if (cpa <= be) return ["Manter", "ok"];
  if (cpa <= be * 1.3) return ["Atenção", "warn"];
  return ["Pausar", "bad"];
}

export { addDays, ymd };
