// Layout, estilo e componentes do painel (HTML no servidor, quase nada de JS).
export const VERSION = "2.2.0";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const brl = (c, dec = true) => c == null ? "—" : (Number(c) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 });
export const num = (n) => n == null ? "—" : Number(n).toLocaleString("pt-BR");
export const pct = (x, d = 1) => x == null || !Number.isFinite(x) ? "—" : `${(x * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
export const mult = (x) => x == null || !Number.isFinite(x) ? "—" : `${x.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;

const I = {
  geral: '<path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z"/>',
  ofertas: '<path d="M21.4 11.6 12.4 2.6A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .6.2 1.1.6 1.4l9 9a2 2 0 0 0 2.8 0l7-7a2 2 0 0 0 0-2.8M6.5 8A1.5 1.5 0 1 1 8 6.5 1.5 1.5 0 0 1 6.5 8"/>',
  trafego: '<path d="M3 3v18h18v-2H5V3zm4 12h3v3H7zm5-5h3v8h-3zm5-4h3v12h-3z"/>',
  criativos: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m6 4v8l6-4z"/>',
  financeiro: '<path d="M12 1v2.1c2.5.3 4 1.8 4.1 4h-2.3c-.1-1.3-1-2.1-2.9-2.1-1.8 0-2.7.8-2.7 1.9 0 1 .8 1.5 3 2 2.9.7 5 1.6 5 4.3 0 2.1-1.6 3.6-4.2 4V20h-2v-2.1C7.5 17.6 6 16 5.9 13.8h2.3c.1 1.4 1.1 2.3 3.2 2.3 2 0 2.8-1 2.8-2 0-1.1-.7-1.7-3.1-2.2-2.7-.6-4.9-1.5-4.9-4.2 0-2 1.6-3.4 3.8-3.8V1z"/>',
  tracking: '<path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2m0 16a6 6 0 1 1 6-6 6 6 0 0 1-6 6m0-9a3 3 0 1 0 3 3 3 3 0 0 0-3-3"/>',
  testes: '<path d="M7 2v2h1v6.3L3.5 18A2.7 2.7 0 0 0 5.8 22h12.4a2.7 2.7 0 0 0 2.3-4L16 10.3V4h1V2zm3 2h4v6.8l1.6 2.7H8.4l1.6-2.7z"/>',
  config: '<path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.3 7.3 0 0 0-1.7-1L15 3h-4l-.4 2.7a7.3 7.3 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.3 7.3 0 0 0 1.7 1L11 21h4l.4-2.7a7.3 7.3 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5"/>',
  vendas: '<path d="M7 18a2 2 0 1 0 2 2 2 2 0 0 0-2-2M1 2v2h2l3.6 7.6-1.4 2.4A2 2 0 0 0 7 17h12v-2H7.4a.3.3 0 0 1-.2-.4l.9-1.6h7.4a2 2 0 0 0 1.8-1l3.6-6.5A1 1 0 0 0 20 4H5.2l-.9-2zm16 16a2 2 0 1 0 2 2 2 2 0 0 0-2-2"/>',
  otimizar: '<path d="M7 2v11h3v9l7-12h-4l4-8z"/>',
  publico: '<path d="M16 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3m-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3m0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5C15 14.2 10.3 13 8 13m8 0c-.3 0-.6 0-1 .1a4.2 4.2 0 0 1 2 3.4V19h6v-2.5c0-2.3-4.7-3.5-7-3.5"/>',
  mais: '<path d="M6 10a2 2 0 1 0 2 2 2 2 0 0 0-2-2m12 0a2 2 0 1 0 2 2 2 2 0 0 0-2-2m-6 0a2 2 0 1 0 2 2 2 2 0 0 0-2-2"/>',
  sync: '<path d="M17.7 6.3A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.8-4.2L13 11h7V4z"/>',
  moon: '<path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9"/>',
};
export const icon = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${I[n] || ""}</svg>`;

// Último campo: aparece na barra do celular (os outros ficam em "Mais").
export const NAV = [
  ["/", "geral", "Geral", 1], ["/vendas", "vendas", "Vendas", 1], ["/trafego", "trafego", "Tráfego", 1], ["/otimizar", "otimizar", "Otimizar", 1],
  ["/criativos", "criativos", "Criativos"], ["/publico", "publico", "Público"], ["/ofertas", "ofertas", "Ofertas"], ["/financeiro", "financeiro", "Financeiro"],
  ["/tracking", "tracking", "Tracking"], ["/testes", "testes", "Testes"], ["/config", "config", "Integrações"],
];

const CSS = `
:root{--bg:#171d2b;--panel:#222a3b;--panel2:#2a3447;--line:#323d53;--txt:#e9edf5;--mut:#8d97ab;--acc:#22c55e;--acc2:#16a34a;--accbg:rgba(34,197,94,.13);
--pri:#1f6bff;--pribg:rgba(31,107,255,.16);--bad:#ef4444;--badbg:rgba(239,68,68,.13);--warn:#f59e0b;--warnbg:rgba(245,158,11,.14);--blue:#3b82f6;--violet:#8b5cf6;--r:10px;--shadow:none}
[data-theme=light]{--bg:#eef1f6;--panel:#ffffff;--panel2:#f5f7fb;--line:#dfe4ee;--txt:#141a26;--mut:#5d6779;--accbg:rgba(22,163,74,.10);--pribg:rgba(31,107,255,.10);--shadow:0 1px 2px rgba(20,26,38,.05)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}button,input,select{font:inherit;color:inherit}
.app{display:flex;min-height:100vh}
.side{width:220px;flex:none;background:#121826;border-right:1px solid var(--line);padding:18px 12px;position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:4px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;letter-spacing:-.02em;padding:4px 10px 18px}
.logo i{width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,var(--pri),#22c55e);display:grid;place-items:center;color:#fff;font-style:normal;font-size:15px}
.nav a{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:10px;color:var(--mut);font-weight:550;min-height:44px}
.nav a:hover{background:var(--panel2);color:var(--txt)}.nav a.on{background:var(--pribg);color:#fff;box-shadow:inset 3px 0 0 var(--pri)}[data-theme=light] .nav a.on{color:var(--pri)}
.side .foot{margin-top:auto;display:flex;gap:6px}
.content{flex:1;min-width:0;padding:0 24px 40px}
.top{padding:16px 0 12px}.resumo{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:12px 14px}.resumo .rh{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.resumo .rh h1{font-size:18px;margin:0 auto 0 0}.resumo .rf{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.resumo label{display:grid;gap:4px;font-size:12px;color:var(--mut);font-weight:650}.resumo .sel{width:100%}.resumo .custdates{display:flex;gap:6px;align-items:center}
.top h1{font-size:20px;margin:0 auto 0 0;letter-spacing:-.02em}
.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;max-width:100%}.chips::-webkit-scrollbar{display:none}
.chip{white-space:nowrap;padding:8px 12px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--mut);font-size:13.5px;font-weight:600;min-height:36px;display:inline-flex;align-items:center}
.chip.on{background:var(--pri);color:#fff;border-color:var(--pri)}
.sel{background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:8px 10px;min-height:38px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:10px;padding:10px 14px;min-height:44px;font-weight:650;cursor:pointer;background:var(--pri);color:#fff}
.btn.ghost{background:var(--panel);color:var(--txt);border:1px solid var(--line)}.btn.sm{min-height:36px;padding:6px 12px;font-size:13.5px}
.grid{display:grid;gap:14px}.g2{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:16px;box-shadow:var(--shadow);min-width:0}
.card h3{margin:0 0 12px;font-size:14px;color:var(--txt);font-weight:700;display:flex;align-items:center;gap:8px;justify-content:space-between}
.sec{margin-top:14px}
.hero{position:relative;overflow:hidden;border-radius:18px;padding:26px 22px;border:1px solid var(--line);
background:radial-gradient(120% 140% at 50% 120%,rgba(34,197,94,.55),rgba(34,197,94,.10) 45%,transparent 70%),linear-gradient(180deg,var(--panel),var(--panel2))}
.hero.neg{background:radial-gradient(120% 140% at 50% 120%,rgba(239,68,68,.45),rgba(239,68,68,.08) 45%,transparent 70%),linear-gradient(180deg,var(--panel),var(--panel2))}
.hero .lbl{color:var(--mut);font-weight:600}.hero .big{font-size:44px;font-weight:800;letter-spacing:-.03em;margin:4px 0 2px;color:var(--acc)}.hero.neg .big{color:var(--bad)}
.hero .row{display:flex;gap:18px;flex-wrap:wrap;color:var(--mut);font-size:14px}
.copilot{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-radius:var(--r);background:var(--panel);border:1px solid var(--line);margin-bottom:14px}
.copilot b{display:block;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--acc);margin-bottom:2px}
.copilot .dot{width:10px;height:10px;border-radius:50%;background:var(--acc);margin-top:6px;flex:none;box-shadow:0 0 0 6px var(--accbg)}
.copilot.bad .dot{background:var(--bad);box-shadow:0 0 0 6px var(--badbg)}.copilot.bad b{color:var(--bad)}
.copilot.warn .dot{background:var(--warn);box-shadow:0 0 0 6px var(--warnbg)}.copilot.warn b{color:var(--warn)}
.kpi .l{color:var(--txt);font-size:13px;font-weight:700;display:flex;justify-content:space-between;gap:6px}
.kpi .v{font-size:22px;font-weight:750;letter-spacing:-.02em;margin:6px 0 2px;white-space:nowrap}
.kpi .f{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:26px}
.delta{font-size:12.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:var(--panel2);color:var(--mut)}
.delta.up{color:var(--acc);background:var(--accbg)}.delta.down{color:var(--bad);background:var(--badbg)}
.spark{width:84px;height:26px}
.funnel .st{display:grid;grid-template-columns:110px 1fr 70px;gap:10px;align-items:center;margin:8px 0}
.funnel .bar{height:30px;border-radius:8px;background:linear-gradient(90deg,var(--acc),#0ea5e9);min-width:4px}
.funnel .lab{color:var(--mut);font-weight:600;font-size:13.5px}.funnel .val{text-align:right;font-weight:700}
.funnel .cv{font-size:12px;color:var(--mut);grid-column:2/4;margin-top:-6px}
.wf .r{display:grid;grid-template-columns:120px 1fr 110px;gap:10px;align-items:center;margin:7px 0;font-size:14px}
.wf .b{height:22px;border-radius:6px}.wf .pos{background:var(--acc)}.wf .neg{background:var(--bad)}.wf .tot{background:var(--blue)}
.wf .n{text-align:right;font-weight:650;white-space:nowrap}
.hbar{display:grid;grid-template-columns:1fr auto;gap:4px 10px;margin:8px 0;font-size:14px}.hbar .t{height:8px;border-radius:9px;background:var(--panel2);grid-column:1/3;overflow:hidden}.hbar .t i{display:block;height:100%;background:var(--acc);border-radius:9px}
.tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:14px}
.tbl th{position:sticky;top:0;background:var(--panel);text-align:right;font-size:12px;color:var(--mut);font-weight:650;text-transform:uppercase;letter-spacing:.04em;padding:10px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.tbl td{padding:11px 10px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
.tbl th:first-child,.tbl td:first-child{text-align:left;white-space:normal;min-width:200px}
.tbl td:first-child{position:sticky;left:0;z-index:1;background:var(--panel)}.tbl th:first-child{left:0;z-index:2}
.tbl tr.sum td:first-child{background:var(--panel2)}
.tbl tr.lv1 td:first-child{padding-left:28px}.tbl tr.lv2 td:first-child{padding-left:48px}
.tbl tr.sum td{font-weight:700;background:var(--panel2)}
.tbl tr:hover td{background:color-mix(in srgb,var(--panel2) 70%,transparent)}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:var(--r);border:1px solid var(--line);background:var(--panel)}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;padding:3px 9px;border-radius:999px;white-space:nowrap;background:var(--panel2);color:var(--mut)}
.badge.good{background:var(--accbg);color:var(--acc)}.badge.ok{background:rgba(59,130,246,.13);color:var(--blue)}.badge.warn{background:var(--warnbg);color:var(--warn)}.badge.bad{background:var(--badbg);color:var(--bad)}
.dotst{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--mut);margin-right:8px;vertical-align:1px}.dotst.on{background:var(--acc)}
.name{display:flex;gap:10px;align-items:center}.name img{width:38px;height:38px;border-radius:8px;object-fit:cover;flex:none;background:var(--panel2)}
.name small{display:block;color:var(--mut);font-size:12px}
.mut{color:var(--mut)}.pos{color:var(--acc)}.negv{color:var(--bad)}
.empty{padding:28px;text-align:center;color:var(--mut)}
.list .it{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid var(--line);align-items:center}.list .it:last-child{border:0}
form.f{display:grid;gap:10px}form.f label{display:grid;gap:4px;font-size:13px;color:var(--mut);font-weight:600}
form.f input,form.f select{background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;min-height:44px;color:var(--txt)}
.code{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:12px;overflow-x:auto;white-space:pre-wrap;word-break:break-all}
.tabs2{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}
.chart{width:100%;height:220px}.chart text{fill:var(--mut);font-size:11px}
.legend{display:flex;gap:14px;font-size:12.5px;color:var(--mut);flex-wrap:wrap}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.loading main{opacity:.55;transition:opacity .15s}
details>summary{list-style:none;cursor:pointer}details>summary::-webkit-details-marker{display:none}
form.f h3{font-size:14px;color:var(--mut)}
.tabs3{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
.tabs3 a{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;text-align:center;font-weight:650;color:var(--mut);min-height:44px}
.tabs3 a.on{color:var(--acc);border-color:var(--acc);box-shadow:inset 0 -2px 0 var(--acc)}
.gridbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.filters label{display:grid;gap:4px;font-size:12.5px;color:var(--mut);font-weight:600}.filters .sel{width:100%;min-width:0}
.lf-grid th{cursor:pointer;user-select:none}.lf-grid th.asc:after{content:" ▲"}.lf-grid th.desc:after{content:" ▼"}
.lf-grid td.nm,.lf-grid th.nm{text-align:left;min-width:220px;max-width:320px;white-space:normal}
.lf-grid td{font-variant-numeric:tabular-nums}.lf-grid tfoot td{font-weight:700;background:var(--panel2)}
.lf-grid .name a{color:var(--txt)}.lf-grid .name a:hover{color:var(--acc);text-decoration:underline}
.tog{flex:none;width:34px;height:20px;border-radius:999px;background:var(--line);position:relative}
.tog:after{content:"";position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
.tog.on{background:var(--blue)}.tog.on:after{left:17px}
dialog#colsdlg{max-width:560px;width:calc(100% - 24px);color:var(--txt);padding:18px}
dialog#colsdlg::backdrop{background:rgba(0,0,0,.55)}
.colslist{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;max-height:60vh;overflow:auto}
.colslist label{display:flex;gap:8px;align-items:center;font-size:14px;min-height:32px}
@media (max-width:760px){.filters{grid-template-columns:1fr 1fr}.colslist{grid-template-columns:1fr}.tabs3 a{padding:10px 4px;font-size:13px}.lf-grid td.nm,.lf-grid th.nm{min-width:150px}}
form.f select,form.f input{width:100%;min-width:0}.grid>*{min-width:0}.code{max-width:100%}
@media (max-width:1100px){.g4{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:1fr}}
@media (max-width:760px){
 .side{position:fixed;bottom:0;top:auto;left:0;right:0;height:auto;width:auto;flex-direction:row;padding:6px 6px calc(6px + env(safe-area-inset-bottom));border-right:0;border-top:1px solid var(--line);z-index:20;overflow-x:auto}
 .logo,.side .foot{display:none}.nav{display:flex;gap:2px;width:100%}
 .nav a{flex:1;flex-direction:column;gap:2px;font-size:9.5px;padding:6px 2px;min-width:0;justify-content:center;letter-spacing:-.01em}
 .nav a span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .spark{width:56px}.delta{white-space:nowrap}.kpi .f{flex-wrap:nowrap}
 .content{padding:0 14px 96px}.g2{grid-template-columns:1fr}.hero .big{font-size:36px}
 .top h1{font-size:18px;width:100%}
 .tbl th:first-child,.tbl td:first-child{min-width:150px;max-width:170px;font-size:13px;overflow-wrap:anywhere}.tbl tr.lv1 td:first-child{padding-left:18px}.tbl tr.lv2 td:first-child{padding-left:26px}.name img{display:none}.kpi .v{font-size:21px}
 .funnel .st{grid-template-columns:86px 1fr 56px}.wf .r{grid-template-columns:96px 1fr 96px}
}
.sugs{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.sug{display:flex;flex-direction:column;gap:4px;padding:14px 16px;border-radius:var(--r);background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--line);box-shadow:var(--shadow);transition:border-color .15s,transform .15s}
.sug:hover{transform:translateY(-1px)}.sug.bad{border-left-color:var(--bad)}.sug.warn{border-left-color:var(--warn)}.sug.good{border-left-color:var(--acc)}
.sug .tag{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.sug b{font-size:15px;line-height:1.3}.sug .why{font-size:13px;color:var(--mut)}.sug .todo{font-size:13.5px;margin-top:2px}
.sug.more{justify-content:center;align-items:center;color:var(--acc);font-weight:650;border-left-color:var(--acc)}
.sech{margin:22px 0 10px;font-size:14px;color:var(--mut);text-transform:uppercase;letter-spacing:.06em}
.cvgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.cvgrid .cv{display:flex;flex-direction:column;gap:2px;padding:12px;border-radius:12px;background:var(--panel2);border:1px solid var(--line)}
.cvgrid .cv b{font-size:24px;letter-spacing:-.02em}.cvgrid .cv span{font-size:13px;font-weight:600}.cvgrid .cv small{font-size:12px}
.r-main{--rc:var(--acc)}.r-bump{--rc:var(--blue)}.r-upsell{--rc:var(--violet)}.r-gift{--rc:var(--mut)}
.legend i.r-main,.legend i.r-bump,.legend i.r-upsell,.legend i.r-gift,.stack i{background:var(--rc)}
.stack{display:flex;height:14px;border-radius:999px;overflow:hidden;background:var(--panel2);gap:2px}.stack i{display:block;height:100%}
.pchips{display:flex;flex-wrap:wrap;gap:5px}
.pchip{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;padding:3px 9px 3px 8px;border-radius:999px;background:color-mix(in srgb,var(--rc) 14%,transparent);color:var(--txt);border:1px solid color-mix(in srgb,var(--rc) 35%,transparent);max-width:100%;overflow-wrap:anywhere}
.pchip:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--rc);flex:none}
.sales{display:grid;gap:6px}
.sale{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:12px 14px;display:grid;gap:6px;box-shadow:var(--shadow)}
.s-top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.s-val{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none}
.s-mid{font-size:13.5px}.s-mid .path i{color:var(--mut);font-style:normal;margin:0 2px}.s-bot{font-size:12.5px}
.pager{display:flex;justify-content:space-between;align-items:center;margin-top:12px}
.offer{margin-bottom:14px}.offer-h{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.offer h2{margin:0 0 2px;font-size:19px}
.ostats{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:8px;margin-top:12px}
.ostats div{display:flex;flex-direction:column;padding:8px 10px;border-radius:10px;background:var(--panel2)}.ostats span{font-size:12px}.ostats b{font-size:16px}
.ptbl td.nm{min-width:200px}.ptbl .sel{min-height:36px;padding:6px 8px}
.chip.cust{cursor:pointer}.custdates{display:flex;gap:6px;align-items:center}
.nav .more{display:none}
.resumo label[hidden]{display:none}
.fun{display:grid;gap:4px}.fr{display:grid;grid-template-columns:150px 1fr 110px;gap:12px;align-items:center}
.fl{display:flex;flex-direction:column}.fl b{font-size:13px}.fl span{font-size:20px;font-weight:750;letter-spacing:-.02em}
.ft{position:relative;height:54px}.fs{position:absolute;inset:0;opacity:.92}.ft span{position:absolute;inset:0;display:grid;place-items:center;font-weight:800;color:#fff;font-size:15px;text-shadow:0 1px 2px rgba(0,0,0,.35)}
.fp{font-weight:700;font-size:14px}.fp small{color:var(--mut);font-weight:600}
.donut{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.donut .dl{fill:var(--mut);font-size:11px}.donut .dv{fill:var(--txt);font-size:17px;font-weight:800}.donut .legend{flex-direction:column;gap:8px}
.appr .it{display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)}.appr .it:last-child{border:0}.appr .rv{display:flex;align-items:center;gap:8px;font-weight:750}
.mini{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mini .card{padding:12px 14px}.mini .kpi .v{font-size:19px}
@media (max-width:760px){.resumo .rf{grid-template-columns:repeat(2,minmax(0,1fr))}.fr{grid-template-columns:96px 1fr 70px;gap:8px}.fl span{font-size:16px}.ft{height:46px}.fp{font-size:12.5px}.fp small{display:none}}
.segs{display:grid;gap:12px}.seg{display:grid;gap:4px}.seg-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}.seg-h .mut{font-size:12.5px;margin-left:auto}
.seg-b{display:flex;align-items:center;gap:8px;height:12px}.seg-b i{display:block;height:8px;border-radius:999px;flex:none;max-width:70%}.seg-b i.sp{background:var(--blue)}.seg-b i.pu{background:var(--acc)}.seg-b small{font-size:11.5px;color:var(--mut)}
.who{margin:0;padding-left:18px;display:grid;gap:6px}.who li{line-height:1.45}
.dow{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;height:150px;align-items:end}.dow div{display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end}.dow i{display:block;width:70%;background:var(--acc);border-radius:6px 6px 2px 2px}.dow b{font-size:13px}.dow span{font-size:12px}
@media (min-width:1000px){.sale{grid-template-columns:minmax(0,1.3fr) minmax(0,1.4fr) 210px 120px;grid-template-areas:"p o d v";align-items:center;padding:10px 14px}.sale .s-top{display:contents}.s-top .pchips{grid-area:p}.s-val{grid-area:v}.s-mid{grid-area:o}.s-bot{grid-area:d}}
.rtag{display:inline-block;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--rc) 16%,transparent);color:var(--rc);vertical-align:1px}
@media (max-width:1100px){.ostats{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:760px){.sugs{grid-template-columns:1fr}.offer-h{flex-direction:column}.nav a.x{display:none}.nav .more{display:flex}
 .nav.open{flex-wrap:wrap}.nav.open a.x{display:flex;flex:1 0 30%;order:-1;flex-direction:row;font-size:13px;justify-content:flex-start;padding:10px 12px;gap:8px}
 .cvgrid .cv b{font-size:20px}}`;

const JS = `
(function(){var busy=false;
function go(url,push){if(busy)return;busy=true;document.body.classList.add('loading');
fetch(url,{headers:{'x-partial':'1'},credentials:'same-origin'}).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(h){
var i=h.indexOf('\\n');document.title=h.slice(0,i);document.getElementById('page').innerHTML=h.slice(i+1);
if(push)history.pushState(null,'',url);window.scrollTo(0,0);mark();grid();}).catch(function(){location.href=url}).finally(function(){busy=false;document.body.classList.remove('loading')})}
function mark(){var p=location.pathname;document.querySelectorAll('.nav a').forEach(function(a){a.classList.toggle('on',a.getAttribute('href').split('?')[0]===p)})}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-nav]');if(!a||e.metaKey||e.ctrlKey)return;e.preventDefault();
var u=new URL(a.href,location.href);if(a.hasAttribute('data-keep')){var q=new URLSearchParams(location.search);['p','de','ate','o'].forEach(function(k){if(q.get(k)&&!u.searchParams.get(k))u.searchParams.set(k,q.get(k))})}go(u.pathname+u.search,true)});
document.addEventListener('change',function(e){var f=e.target.closest&&e.target.closest('form[data-auto]');if(f){var ps=f.querySelector('select[name=p]'),c=f.querySelector('.cust');if(ps&&c){if(ps.value==='custom'){c.hidden=false;var d1=f.querySelector('[name=de]').value,d2=f.querySelector('[name=ate]').value;if(!d1||!d2)return}else{f.querySelectorAll('.cust input').forEach(function(i){i.value=''})}}var u=new URL(f.action||location.href,location.href);new FormData(f).forEach(function(v,k){if(v)u.searchParams.set(k,v);else u.searchParams.delete(k)});go(u.pathname+u.search,true)}});
document.addEventListener('click',function(e){var m=e.target.closest&&e.target.closest('.nav .more');var n=document.querySelector('.nav');if(m){e.preventDefault();n.classList.toggle('open');return}if(n&&n.classList.contains('open')&&e.target.closest('.nav a'))n.classList.remove('open')},true);
window.addEventListener('popstate',function(){go(location.pathname+location.search,false)});
function grid(){var t=document.querySelector('table.lf-grid');if(!t)return;
var K='lf_cols',def=[].map.call(document.querySelectorAll('#colsdlg input'),function(i){return i.dataset.def==='1'?i.value:null}).filter(Boolean),cols;
try{cols=JSON.parse(localStorage.getItem(K)||'null')}catch(e){}if(!cols)cols=def;
function apply(){var st=document.getElementById('lfcolcss');if(!st){st=document.createElement('style');st.id='lfcolcss';document.head.appendChild(st)}
var all=[].map.call(document.querySelectorAll('#colsdlg input'),function(i){return i.value});
st.textContent=all.filter(function(k){return cols.indexOf(k)<0}).map(function(k){return '.lf-grid [data-c="'+k+'"]{display:none}'}).join('');
document.querySelectorAll('#colsdlg input').forEach(function(i){i.checked=cols.indexOf(i.value)>=0})}
apply();var dlg=document.getElementById('colsdlg');
document.querySelector('[data-cols]').onclick=function(){dlg.showModal()};
dlg.querySelectorAll('[data-close]').forEach(function(b){b.onclick=function(){cols=[].filter.call(dlg.querySelectorAll('input'),function(i){return i.checked}).map(function(i){return i.value});try{localStorage.setItem(K,JSON.stringify(cols))}catch(e){}apply();dlg.close()}});
dlg.querySelector('[data-reset]').onclick=function(){cols=def.slice();apply()};
t.querySelectorAll('th[data-sort]').forEach(function(th,ix){th.onclick=function(){var k=th.dataset.sort,dir=th.classList.contains('desc')?1:-1;
t.querySelectorAll('th').forEach(function(x){x.classList.remove('asc','desc')});th.classList.add(dir<0?'desc':'asc');
var tb=t.tBodies[0],rs=[].slice.call(tb.rows);rs.sort(function(a,b){var A=a.cells[ix],B=b.cells[ix];
if(k==='name')return dir*A.textContent.localeCompare(B.textContent,'pt');var x=parseFloat(A.dataset.v),y=parseFloat(B.dataset.v);
if(isNaN(x))x=parseFloat((A.textContent||'').replace(/[^0-9,-]/g,'').replace(',','.'))||0;if(isNaN(y))y=parseFloat((B.textContent||'').replace(/[^0-9,-]/g,'').replace(',','.'))||0;return dir*(x-y)});
rs.forEach(function(r){tb.appendChild(r)})}})}
grid();
})();`;

/** Página inteira (ou só o miolo, quando a troca de aba pede x-partial). */
export function page(req, { title, active, body, url }) {
  const theme = (req.headers.get("cookie") || "").includes("lf_theme=light") ? "light" : "dark";
  const keep = new URLSearchParams();
  for (const k of ["p", "de", "ate", "o"]) if (url.searchParams.get(k)) keep.set(k, url.searchParams.get(k));
  const qs = keep.toString() ? `?${keep}` : "";
  const inner = body;
  if (req.headers.get("x-partial") === "1") {
    return new Response(`${title} · Letalfy\n${inner}`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  const nav = NAV.map(([href, ic, label, m]) => `<a href="${href}${qs}" data-nav data-keep class="${active === ic ? "on" : ""}${m ? "" : " x"}">${icon(ic)}<span>${label}</span></a>`).join("")
    + `<a href="#" class="more" role="button">${icon("mais")}<span>Mais</span></a>`;
  const html = `<!doctype html><html lang="pt-BR" data-theme="${theme}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="${theme === "light" ? "#f4f6f5" : "#0a0c0b"}">
<meta name="letalfy-version" content="${VERSION}"><title>${esc(title)} · Letalfy</title><style>${CSS}</style></head><body>
<div class="app"><aside class="side"><div class="logo"><i>L</i>Letalfy</div><nav class="nav">${nav}</nav>
<div class="foot"><form method="post" action="/tema"><button class="btn ghost sm" title="Trocar tema">${icon("moon", 16)} Tema</button></form></div></aside>
<div class="content"><div id="page">${inner}</div></div></div><script>${JS}</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** Barra do topo no estilo da Utmify: título, "Atualizar" e filtros com nome. */
export function topbar(url, title, period, offers, { periods = true, offerFilter = true, extra = "" } = {}) {
  const PERIODS = [["hoje", "Hoje"], ["ontem", "Ontem"], ["7d", "Últimos 7 dias"], ["30d", "Últimos 30 dias"], ["mes", "Este mês"], ["mespassado", "Mês passado"], ["tudo", "Todo o período"], ["custom", "Escolher datas"]];
  const o = url.searchParams.get("o") || "";
  const isC = period.key === "custom";
  const perSel = periods ? `<label>Período de visualização<select class="sel" name="p">${PERIODS.map(([k, l]) => `<option value="${k}" ${period.key === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="cust" ${isC ? "" : "hidden"}>Datas<span class="custdates"><input class="sel" type="date" name="de" value="${isC ? period.from : ""}" aria-label="De"><span class="mut">até</span><input class="sel" type="date" name="ate" value="${isC ? period.to : ""}" aria-label="Até"></span></label>` : "";
  const offerSel = offerFilter && offers.length ? `<label>Oferta<select class="sel" name="o"><option value="">Qualquer</option>${offers.map((f) => `<option value="${f.id}" ${String(f.id) === o ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label>` : "";
  const filters = perSel || offerSel || extra ? `<form data-auto action="${url.pathname}" class="rf">${!periods && url.searchParams.get("p") ? `<input type="hidden" name="p" value="${esc(url.searchParams.get("p"))}">` : ""}${perSel}${offerSel}${extra}</form>` : "";
  return `<div class="top"><div class="resumo"><div class="rh"><h1>${esc(title)}</h1><span class="mut" style="font-size:12.5px">Atualizado agora</span>
    <form method="post" action="/api/sync"><button class="btn sm" title="Puxar dados do Meta agora">${icon("sync", 16)} Atualizar</button></form></div>${filters}</div></div>`;
}

export function delta(cur, prev, { invert = false } = {}) {
  if (prev == null || cur == null || !Number.isFinite(cur) || !Number.isFinite(prev)) return "";
  if (prev === 0) return cur === 0 ? "" : `<span class="delta ${(cur > 0) !== invert ? "up" : "down"}">novo</span>`;
  const d = (cur - prev) / Math.abs(prev);
  if (Math.abs(d) < 0.005) return `<span class="delta">0%</span>`;
  const good = (d > 0) !== invert;
  return `<span class="delta ${good ? "up" : "down"}">${d > 0 ? "▲" : "▼"} ${Math.abs(d * 100).toFixed(0)}%</span>`;
}

export function spark(values, color = "var(--acc)") {
  const v = values.length ? values : [0];
  const max = Math.max(...v), min = Math.min(...v, 0), w = 84, h = 26, span = max - min || 1;
  const pts = v.map((x, i) => `${(v.length === 1 ? w : (i / (v.length - 1)) * w).toFixed(1)},${(h - 2 - ((x - min) / span) * (h - 4)).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.join(" ")}"/></svg>`;
}

export function kpi(label, value, { d = "", sp = "", hint = "" } = {}) {
  return `<div class="card kpi"><div class="l"><span>${label}</span>${hint ? `<span title="${esc(hint)}">ⓘ</span>` : ""}</div><div class="v">${value}</div><div class="f">${d || "<span></span>"}${sp}</div></div>`;
}

export const badge = (text, tone = "") => `<span class="badge ${tone}">${esc(text)}</span>`;

/** Gráfico do período: barras de gasto + linhas de faturamento e lucro. */
export function dailyChart(rows) {
  if (!rows.length) return `<div class="empty">Sem dados no período.</div>`;
  const W = 720, H = 220, P = { l: 52, r: 10, t: 10, b: 24 };
  const vals = rows.flatMap((r) => [r.spend, r.gross, r.profit]);
  const max = Math.max(...vals, 1), min = Math.min(...vals, 0), span = max - min;
  const x = (i) => P.l + (rows.length === 1 ? (W - P.l - P.r) / 2 : (i / (rows.length - 1)) * (W - P.l - P.r));
  const y = (v) => P.t + (1 - (v - min) / span) * (H - P.t - P.b);
  const bw = Math.max(2, Math.min(22, ((W - P.l - P.r) / rows.length) * 0.55));
  const ticks = [0, 0.5, 1].map((t) => min + span * t);
  const line = (k, c) => `<polyline fill="none" stroke="${c}" stroke-width="2.2" stroke-linejoin="round" points="${rows.map((r, i) => `${x(i).toFixed(1)},${y(r[k]).toFixed(1)}`).join(" ")}"/>`;
  const every = Math.ceil(rows.length / 8);
  return `<div class="legend"><span><i style="background:#f59e0b"></i>Gasto</span><span><i style="background:var(--blue)"></i>Faturamento</span><span><i style="background:var(--acc)"></i>Lucro</span></div>
  <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Gasto, faturamento e lucro por dia">
  ${ticks.map((t) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end">${(t / 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</text>`).join("")}
  ${rows.map((r, i) => `<rect x="${x(i) - bw / 2}" y="${y(Math.max(r.spend, 0))}" width="${bw}" height="${Math.max(0, y(0) - y(r.spend))}" rx="3" fill="#f59e0b" opacity=".75"/>`).join("")}
  ${line("gross", "var(--blue)")}${line("profit", "var(--acc)")}
  ${rows.map((r, i) => i % every === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${r.d.slice(8, 10)}/${r.d.slice(5, 7)}</text>` : "").join("")}
  </svg>`;
}

/** Funil de verdade: cada etapa é um trapézio que afina até a próxima. */
export function funnelChart(steps) {
  const max = Math.max(...steps.map((s) => s[1]), 1);
  const w = steps.map((s) => 26 + 74 * Math.sqrt(Math.max(0, s[1]) / max));
  for (let i = 1; i < w.length; i++) w[i] = Math.min(w[i], w[i - 1]);
  const colors = ["#1f6bff", "#2f86f6", "#3aa0e6", "#2db9a0", "#22c55e"];
  return `<div class="fun">${steps.map(([label, v], i) => {
    const a = w[i], b = i < w.length - 1 ? w[i + 1] : Math.max(18, w[i] * 0.82);
    const cp = `polygon(${(100 - a) / 2}% 0,${(100 + a) / 2}% 0,${(100 + b) / 2}% 100%,${(100 - b) / 2}% 100%)`;
    const prev = i ? steps[i - 1][1] : null;
    return `<div class="fr"><div class="fl"><b>${label}</b><span>${num(v)}</span></div>
      <div class="ft"><div class="fs" style="clip-path:${cp};background:${colors[i % colors.length]}"></div><span>${i ? (prev ? pct(v / prev, 1) : "—") : "100%"}</span></div>
      <div class="fp">${i ? `${max ? pct(v / steps[0][1] || 0, 1) : "—"} <small>do topo</small>` : ""}</div></div>`;
  }).join("")}</div>`;
}

/** Rosca (vendas por forma de pagamento etc.). */
export function donut(parts, center = "") {
  const tot = parts.reduce((a, p) => a + p.v, 0);
  const R = 52, C = 2 * Math.PI * R;
  let off = 0;
  const arcs = tot ? parts.filter((p) => p.v > 0).map((p) => { const len = (p.v / tot) * C; const el = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${p.c}" stroke-width="18" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(p.l)}: ${p.v}</title></circle>`; off += len; return el; }).join("")
    : `<circle r="${R}" cx="70" cy="70" fill="none" stroke="var(--line)" stroke-width="18"/>`;
  return `<div class="donut"><svg viewBox="0 0 140 140" width="150" height="150">${arcs}<text x="70" y="66" text-anchor="middle" class="dl">Total</text><text x="70" y="86" text-anchor="middle" class="dv">${center}</text></svg>
    <div class="legend">${parts.map((p) => `<span><i style="background:${p.c}"></i>${esc(p.l)} <b>${tot ? pct(p.v / tot, 0) : "—"}</b></span>`).join("")}</div></div>`;
}

/** Anel com porcentagem (taxa de aprovação). */
export function ring(x, color = "var(--acc)") {
  const R = 16, C = 2 * Math.PI * R, v = x == null ? 0 : Math.max(0, Math.min(1, x));
  return `<svg width="40" height="40" viewBox="0 0 40 40" class="ring"><circle r="${R}" cx="20" cy="20" fill="none" stroke="var(--line)" stroke-width="4"/>
    <circle r="${R}" cx="20" cy="20" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${v * C} ${C}" transform="rotate(-90 20 20)"/></svg>`;
}

export function hoursChart(hours) {
  const W = 720, H = 140, max = Math.max(...hours, 1), bw = (W - 20) / 24;
  return `<svg class="chart" style="height:150px" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Vendas por hora">
  ${hours.map((n, i) => `<rect x="${10 + i * bw + 3}" y="${H - 22 - (n / max) * (H - 32)}" width="${bw - 6}" height="${(n / max) * (H - 32)}" rx="4" fill="var(--acc)" opacity="${n ? 0.9 : 0.15}"><title>${i}h: ${n} venda(s)</title></rect>${i % 3 === 0 ? `<text x="${10 + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${String(i).padStart(2, "0")}h</text>` : ""}`).join("")}</svg>`;
}

