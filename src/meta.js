import { localDate, nowIso, setHealth } from "./util.js";

const G = "https://graph.facebook.com/v21.0";
const IC = ["offsite_conversion.fb_pixel_initiate_checkout", "omni_initiated_checkout", "initiate_checkout"];
const PUR = ["offsite_conversion.fb_pixel_purchase", "omni_purchase", "purchase"];

function act(actions, types) {
  if (!Array.isArray(actions)) return 0;
  let best = 0; // tipos equivalentes: usa o maior para não somar em dobro
  for (const t of types) { const a = actions.find((x) => x.action_type === t); if (a) best = Math.max(best, Number(a.value) || 0); }
  return Math.round(best);
}

const vsum = (a) => Array.isArray(a) ? Math.round(a.reduce((t, x) => t + (Number(x.value) || 0), 0)) : 0;

async function gget(env, path, params = {}, token = env.META_TOKEN) {
  if (env.META_MOCK === "1") return mockGraph(path, params);
  const u = new URL(path.startsWith("http") ? path : G + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
  if (!path.startsWith("http")) u.searchParams.set("access_token", token);
  const res = await fetch(u, { headers: { accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Meta ${res.status}: ${data.error?.message || "erro"}`.slice(0, 300));
  return data;
}

async function gall(env, path, params, token) {
  const out = [];
  let page = await gget(env, path, params, token);
  for (let i = 0; i < 50; i++) {
    out.push(...(page.data || []));
    if (!page.paging?.next) break;
    page = await gget(env, page.paging.next, {}, token);
  }
  return out;
}

async function usdRate(env) {
  const r = await env.DB.prepare("SELECT rate FROM fx WHERE pair='USDBRL'").first();
  return r?.rate || null;
}

export async function syncMeta(env, { days = 3 } = {}) {
  if (!env.META_TOKEN && env.META_MOCK !== "1") { await setHealth(env, "meta_sync", false, "META_TOKEN não cadastrado"); return { skipped: true }; }
  try {
    const wanted = (await env.DB.prepare("SELECT value FROM settings WHERE key='meta_accounts'").first())?.value;
    // META_TOKEN pode ter vários tokens separados por vírgula (um por BM)
    const tokens = String(env.META_TOKEN || "mock").split(",").map((t) => t.trim()).filter(Boolean);
    let accounts = [];
    const seenAcc = new Set();
    for (const tk of tokens) {
      for (const a of await gall(env, "/me/adaccounts", { fields: "account_id,name,currency,account_status", limit: "200" }, tk)) {
        if (!seenAcc.has(a.account_id)) { seenAcc.add(a.account_id); accounts.push({ ...a, token: tk }); }
      }
    }
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('meta_seen', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .bind(JSON.stringify(accounts.map((a) => ({ id: String(a.account_id), name: a.name, status: a.account_status })))).run();
    if (wanted) { const set = new Set(wanted.split(",").map((s) => s.trim().replace(/^act_/, ""))); accounts = accounts.filter((a) => set.has(String(a.account_id))); }
    // Conta nova ganha 90 dias de histórico (uma por rodada, para não estourar o limite de chamadas)
    let done = [];
    try { done = JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key='meta_backfilled'").first())?.value || "[]"); } catch {}
    const tz = Number(env.TZ_OFFSET_MIN || -180);
    const until = localDate(new Date(), tz);
    const usd = await usdRate(env);
    let rows = 0, backfilled = null;

    for (const acc of accounts) {
      const id = `act_${acc.account_id}`;
      let span = days;
      if (!done.includes(String(acc.account_id)) && !backfilled) { span = 90; backfilled = String(acc.account_id); }
      const since = localDate(new Date(Date.now() - (span - 1) * 86400000), tz);
      const toBrl = (v) => acc.currency === "BRL" ? v : acc.currency === "USD" && usd ? v * usd : v;
      const ins = await gall(env, `/${id}/insights`, {
        level: "ad", time_increment: "1", time_range: { since, until }, limit: "500",
        fields: "ad_id,adset_id,campaign_id,spend,impressions,inline_link_clicks,actions,video_thruplay_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p100_watched_actions",
      }, acc.token);
      const stmts = ins.map((r) => env.DB.prepare(
        `INSERT INTO meta_insights (date, ad_id, account_id, campaign_id, adset_id, spend_cents, spend_raw, currency, impressions, link_clicks, lpv, ic, purchases, updated_at, v3s, vthru, vp25, vp50, vp75, vp100)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)
         ON CONFLICT(date, ad_id) DO UPDATE SET spend_cents=?6, spend_raw=?7, currency=?8, impressions=?9, link_clicks=?10, lpv=?11, ic=?12, purchases=?13, updated_at=?14,
           v3s=?15, vthru=?16, vp25=?17, vp50=?18, vp75=?19, vp100=?20`,
      ).bind(
        r.date_start, r.ad_id, acc.account_id, r.campaign_id, r.adset_id,
        Math.round(toBrl(Number(r.spend) || 0) * 100), Number(r.spend) || 0, acc.currency,
        Number(r.impressions) || 0, Number(r.inline_link_clicks) || 0,
        act(r.actions, ["landing_page_view"]), act(r.actions, IC), act(r.actions, PUR), nowIso(),
        act(r.actions, ["video_view"]), vsum(r.video_thruplay_watched_actions), vsum(r.video_p25_watched_actions),
        vsum(r.video_p50_watched_actions), vsum(r.video_p75_watched_actions), vsum(r.video_p100_watched_actions),
      ));
      for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
      rows += ins.length;

      // Nomes, status, orçamento e miniatura
      const camps = await gall(env, `/${id}/campaigns`, { fields: "id,name,status,effective_status,daily_budget", limit: "500" }, acc.token);
      const sets = await gall(env, `/${id}/adsets`, { fields: "id,name,campaign_id,status,effective_status,daily_budget", limit: "500" }, acc.token);
      const ads = await gall(env, `/${id}/ads`, { fields: "id,name,adset_id,campaign_id,status,effective_status,creative{id,thumbnail_url}", limit: "500" }, acc.token);
      const up = (e, level) => env.DB.prepare(
        `INSERT INTO meta_entities (id, level, account_id, campaign_id, adset_id, name, status, effective_status, daily_budget_cents, thumb, creative_id, updated_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
         ON CONFLICT(id) DO UPDATE SET name=?6, status=?7, effective_status=?8, daily_budget_cents=?9, thumb=COALESCE(?10, thumb), creative_id=COALESCE(?11, creative_id), updated_at=?12`,
      ).bind(
        e.id, level, acc.account_id, e.campaign_id || (level === "campaign" ? e.id : null), e.adset_id || (level === "adset" ? e.id : null),
        e.name, e.status, e.effective_status, e.daily_budget != null ? Math.round(toBrl(Number(e.daily_budget))) : null,
        e.creative?.thumbnail_url || null, e.creative?.id || null, nowIso(),
      );
      const ent = [...camps.map((e) => up(e, "campaign")), ...sets.map((e) => up(e, "adset")), ...ads.map((e) => up(e, "ad"))];
      for (let i = 0; i < ent.length; i += 50) await env.DB.batch(ent.slice(i, i + 50));

      // Histórico de orçamento: grava só quando muda (orçamento ou status)
      const last = await env.DB.prepare(
        `SELECT b.entity_id, b.daily_budget_cents, b.status FROM budget_history b
         JOIN (SELECT entity_id, MAX(at) at FROM budget_history GROUP BY entity_id) m ON m.entity_id=b.entity_id AND m.at=b.at`,
      ).all();
      const prev = new Map(last.results.map((r) => [r.entity_id, r]));
      const now = nowIso();
      const hist = [...camps.map((e) => [e, "campaign"]), ...sets.map((e) => [e, "adset"])]
        .filter(([e]) => {
          const b = e.daily_budget != null ? Math.round(toBrl(Number(e.daily_budget))) : null;
          const p = prev.get(e.id);
          return !p || p.daily_budget_cents !== b || p.status !== e.effective_status;
        })
        .map(([e, level]) => env.DB.prepare("INSERT OR IGNORE INTO budget_history (entity_id, level, at, daily_budget_cents, status) VALUES (?,?,?,?,?)")
          .bind(e.id, level, now, e.daily_budget != null ? Math.round(toBrl(Number(e.daily_budget))) : null, e.effective_status));
      for (let i = 0; i < hist.length; i += 50) await env.DB.batch(hist.slice(i, i + 50));
    }
    if (backfilled) {
      done.push(backfilled);
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('meta_backfilled', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(done)).run();
    }
    await setHealth(env, "meta_sync", true, `${accounts.length} conta(s), ${rows} linhas até ${until}${backfilled ? ` (histórico de 90 dias da conta ${backfilled})` : ""}`);
    return { accounts: accounts.length, rows };
  } catch (e) {
    await setHealth(env, "meta_sync", false, String(e.message || e));
    return { error: String(e.message || e) };
  }
}

/**
 * Público: o mesmo resultado aberto por idade/sexo, estado e posicionamento.
 * Roda de hora em hora (é mais pesado). Conta nova ganha 30 dias de histórico.
 */
const BREAKS = [["age_gender", "age,gender"], ["region", "region"], ["placement", "publisher_platform,platform_position"]];
export async function syncBreakdowns(env, { days = 3 } = {}) {
  if (!env.META_TOKEN && env.META_MOCK !== "1") return { skipped: true };
  try {
    const seen = JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key='meta_seen'").first())?.value || "[]");
    const wanted = (await env.DB.prepare("SELECT value FROM settings WHERE key='meta_accounts'").first())?.value;
    let ids = seen.map((a) => String(a.id));
    if (wanted) { const set = new Set(wanted.split(",").map((x) => x.trim().replace(/^act_/, ""))); ids = ids.filter((i) => set.has(i)); }
    let done = [];
    try { done = JSON.parse((await env.DB.prepare("SELECT value FROM settings WHERE key='breakdowns_backfilled'").first())?.value || "[]"); } catch {}
    const tokens = String(env.META_TOKEN || "mock").split(",").map((t) => t.trim()).filter(Boolean);
    const tz = Number(env.TZ_OFFSET_MIN || -180);
    const until = localDate(new Date(), tz);
    const usd = await usdRate(env);
    let rows = 0, backfilled = null;
    for (const accId of ids) {
      let span = days;
      if (!done.includes(accId) && !backfilled) { span = 30; backfilled = accId; }
      const since = localDate(new Date(Date.now() - (span - 1) * 86400000), tz);
      // Descobre qual token enxerga a conta e a moeda dela
      let tk = null, currency = "BRL";
      for (const t of tokens) { try { const a = await gget(env, `/act_${accId}`, { fields: "currency" }, t); tk = t; currency = a.currency || "BRL"; break; } catch {} }
      if (!tk) continue;
      const toBrl = (v) => currency === "BRL" ? v : currency === "USD" && usd ? v * usd : v;
      for (const [kind, br] of BREAKS) {
        const ins = await gall(env, `/act_${accId}/insights`, {
          level: "ad", time_increment: "1", time_range: { since, until }, limit: "500", breakdowns: br,
          fields: "ad_id,campaign_id,spend,impressions,inline_link_clicks,actions",
        }, tk);
        const stmts = ins.map((r) => {
          const [k1, k2] = kind === "age_gender" ? [r.age, r.gender] : kind === "region" ? [r.region, ""] : [r.publisher_platform, r.platform_position];
          return env.DB.prepare(
            `INSERT INTO meta_breakdowns (date, ad_id, kind, k1, k2, account_id, campaign_id, spend_cents, impressions, link_clicks, ic, purchases, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)
             ON CONFLICT(date, ad_id, kind, k1, k2) DO UPDATE SET spend_cents=?8, impressions=?9, link_clicks=?10, ic=?11, purchases=?12, updated_at=?13`,
          ).bind(r.date_start, r.ad_id, kind, String(k1 || "?").slice(0, 80), String(k2 || "").slice(0, 80), accId, r.campaign_id,
            Math.round(toBrl(Number(r.spend) || 0) * 100), Number(r.impressions) || 0, Number(r.inline_link_clicks) || 0,
            act(r.actions, IC), act(r.actions, PUR), nowIso());
        });
        for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
        rows += ins.length;
      }
    }
    if (backfilled) {
      done.push(backfilled);
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('breakdowns_backfilled', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(done)).run();
    }
    await setHealth(env, "meta_publico", true, `${ids.length} conta(s), ${rows} linhas até ${until}${backfilled ? ` (30 dias da conta ${backfilled})` : ""}`);
    return { rows };
  } catch (e) {
    await setHealth(env, "meta_publico", false, String(e.message || e));
    return { error: String(e.message || e) };
  }
}

/** Cotação do dólar: Yahoo BRL=X → PTAX do Banco Central → AwesomeAPI. */
export async function syncFx(env) {
  if (env.META_MOCK === "1") {
    await env.DB.prepare("INSERT INTO fx(pair, rate, source, at) VALUES ('USDBRL', 5.42, 'simulado', ?) ON CONFLICT(pair) DO UPDATE SET rate=5.42, source='simulado', at=excluded.at").bind(nowIso()).run();
    await setHealth(env, "fx", true, "5.4200 (simulado)");
    return;
  }
  const tries = [
    ["Yahoo", async () => {
      const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/BRL=X?interval=1d&range=1d", { headers: { "user-agent": "Mozilla/5.0" } });
      return (await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice;
    }],
    ["PTAX Banco Central", async () => {
      for (let back = 0; back < 6; back++) {
        const d = new Date(Date.now() - back * 86400000);
        const s = `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}-${d.getUTCFullYear()}`;
        const r = await fetch(`https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarDia(dataCotacao=@d)?@d='${s}'&$format=json`);
        const v = (await r.json())?.value?.at(-1)?.cotacaoVenda;
        if (v) return v;
      }
      return null;
    }],
    ["AwesomeAPI", async () => Number((await (await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL")).json())?.USDBRL?.bid)],
  ];
  for (const [source, fn] of tries) {
    try {
      const rate = Number(await fn());
      if (rate > 1 && rate < 20) {
        await env.DB.prepare("INSERT INTO fx(pair, rate, source, at) VALUES ('USDBRL', ?1, ?2, ?3) ON CONFLICT(pair) DO UPDATE SET rate=?1, source=?2, at=?3")
          .bind(rate, source, nowIso()).run();
        await setHealth(env, "fx", true, `${rate.toFixed(4)} (${source})`);
        return;
      }
    } catch { /* tenta a próxima fonte */ }
  }
  await setHealth(env, "fx", false, "nenhuma fonte respondeu");
}

/** Apaga o que não precisa guardar. */
export async function purge(env) {
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET name=NULL, phone=NULL WHERE (name IS NOT NULL OR phone IS NOT NULL) AND (status='approved' OR created_at < datetime('now','-7 days'))"),
    env.DB.prepare("DELETE FROM events WHERE at < datetime('now','-120 days')"),
    env.DB.prepare("DELETE FROM visits WHERE last_at < datetime('now','-120 days')"),
    env.DB.prepare("DELETE FROM webhook_seen WHERE at < datetime('now','-30 days')"),
    env.DB.prepare("DELETE FROM bot_hits WHERE day < date('now','-120 days')"),
    env.DB.prepare("DELETE FROM capi_sent WHERE at < datetime('now','-30 days')"),
    env.DB.prepare("DELETE FROM pixel_log WHERE day < date('now','-120 days')"),
  ]);
}

// ---------- dados simulados para testar sem o Meta ----------
function mockBreak(br, today) {
  const base = { date_start: today, ad_id: "120200000002001", campaign_id: "120200000009001" };
  const row = (o, spend, imp, clicks, ic, pur) => ({ ...base, ...o, spend: String(spend), impressions: String(imp), inline_link_clicks: String(clicks),
    actions: [{ action_type: "initiate_checkout", value: String(ic) }, { action_type: "purchase", value: String(pur) }] });
  if (br === "age,gender") return [row({ age: "35-44", gender: "female" }, 20, 1500, 60, 7, 2), row({ age: "45-54", gender: "female" }, 12, 900, 30, 4, 1), row({ age: "25-34", gender: "male" }, 8, 600, 10, 1, 0)];
  if (br === "region") return [row({ region: "Sao Paulo (state)" }, 18, 1200, 50, 6, 2), row({ region: "Minas Gerais" }, 10, 800, 25, 3, 1), row({ region: "Bahia" }, 9, 700, 12, 1, 0)];
  return [row({ publisher_platform: "instagram", platform_position: "instagram_reels" }, 22, 1800, 70, 8, 2), row({ publisher_platform: "facebook", platform_position: "feed" }, 15, 1000, 25, 3, 1), row({ publisher_platform: "audience_network", platform_position: "an_classic" }, 5, 700, 3, 0, 0)];
}
function mockGraph(path, params) {
  const today = localDate();
  const ystd = localDate(new Date(Date.now() - 86400000));
  if (path.startsWith("/me/adaccounts")) return { data: [{ account_id: "111", name: "Conta Teste", currency: "BRL" }] };
  if (path.endsWith("/insights") && params?.breakdowns) return { data: mockBreak(params.breakdowns, today) };
  if (/^\/act_\d+$/.test(path)) return { id: path.slice(1), currency: "BRL" };
  if (path.endsWith("/insights")) return { data: [
    { date_start: today, ad_id: "120200000002001", adset_id: "120200000001001", campaign_id: "120200000009001", spend: "42.50", impressions: "3100", inline_link_clicks: "120",
      actions: [{ action_type: "landing_page_view", value: "90" }, { action_type: "omni_initiated_checkout", value: "14" }, { action_type: "initiate_checkout", value: "14" }, { action_type: "purchase", value: "3" }] },
    { date_start: ystd, ad_id: "120200000002002", adset_id: "120200000001001", campaign_id: "120200000009001", spend: "30.00", impressions: "2500", inline_link_clicks: "70",
      actions: [{ action_type: "landing_page_view", value: "50" }] },
  ] };
  if (path.endsWith("/campaigns")) return { data: [{ id: "120200000009001", name: "TESTE 1 cobre-leito", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "3000" }] };
  if (path.endsWith("/adsets")) return { data: [{ id: "120200000001001", name: "Conjunto A", campaign_id: "120200000009001", status: "ACTIVE", effective_status: "ACTIVE" }] };
  if (path.endsWith("/ads")) return { data: [
    { id: "120200000002001", name: "Criativo 1", adset_id: "120200000001001", campaign_id: "120200000009001", status: "ACTIVE", effective_status: "ACTIVE", creative: { id: "c1", thumbnail_url: "https://example.com/t1.jpg" } },
    { id: "120200000002002", name: "Criativo 2", adset_id: "120200000001001", campaign_id: "120200000009001", status: "PAUSED", effective_status: "PAUSED", creative: { id: "c2" } },
  ] };
  return { data: [] };
}
