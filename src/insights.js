// Sugestões automáticas: o que trocar ou mexer (criativo, página, checkout, order bump, upsell, escala).
// Cada regra só fala quando tem dado suficiente, e mostra o número que a motivou.
import { brl, pct } from "./ui.js";

const P = (x) => pct(x, 1);

/**
 * @param ctx { cur (summary), conv (conversions), ads (adRows), ents, tired, bes, offerOf(cid), offers, nameOf(ad) }
 * @returns [{ area, tone: bad|warn|good, title, why, todo, link }]
 */
export function suggestions(ctx) {
  const { cur, conv, ads, tired, bes, offerOf, offers, ents } = ctx;
  const out = [];
  const adName = (a) => ents.get(a.ad_id)?.name || (a.u_a ? String(a.u_a).split("|")[0] : null) || `anúncio ${a.ad_id}`;
  const campName = (id, utm) => ents.get(id)?.name || (utm ? String(utm).split("|")[0] : null) || `campanha ${id}`;
  const beOf = (cid) => { const o = offerOf(cid); return o ? bes.get(o.id) : null; };

  // ---------- Criativos ----------
  for (const a of ads) {
    const be = beOf(a.campaign_id);
    const ctr = a.imp ? a.clicks / a.imp : null;
    const con = a.clicks ? a.lpv / a.clicks : null;
    const icr = a.lpv ? a.ic / a.lpv : null;
    const link = `/trafego?nivel=anuncios&q=${encodeURIComponent(adName(a).slice(0, 40))}`;
    const limit = Math.max(be ? be * 1.5 : 0, 5000);
    if (a.spend >= limit && !a.allsales && !a.pend) {
      out.push({ area: "Criativo", tone: "bad", title: `Pausar "${adName(a)}"`, link,
        why: `Gastou ${brl(a.spend)} sem nenhuma venda nem Pix gerado${be ? ` (equilíbrio da oferta: ${brl(be)} por venda)` : ""}.`,
        todo: "Pause e coloque o orçamento no anúncio que mais vende." });
      continue;
    }
    if (tired.has(a.ad_id)) {
      const t = tired.get(a.ad_id);
      out.push({ area: "Criativo", tone: "warn", title: `Trocar o criativo "${adName(a)}"`, link,
        why: `O CTR caiu de ${P(t.ctr11)} para ${P(t.ctr3)} nos últimos 3 dias: o público já cansou dele.`,
        todo: "Suba uma variação com o mesmo ângulo e um gancho novo nos 3 primeiros segundos." });
    } else if (a.v3s && a.imp >= 3000 && a.v3s / a.imp < 0.2) {
      out.push({ area: "Criativo", tone: "warn", title: `Hook fraco em "${adName(a)}"`, link,
        why: `Só ${P(a.v3s / a.imp)} assistem os 3 primeiros segundos (bom é acima de 30%).`,
        todo: "Troque só o hook (os 3 primeiros segundos) e mantenha o body. Veja em Criativos qual hook está segurando mais." });
    } else if (a.v3s >= 1000 && a.v3s / a.imp >= 0.3 && a.vp75 / a.v3s < 0.08) {
      out.push({ area: "Criativo", tone: "warn", title: `Body perde as pessoas em "${adName(a)}"`, link,
        why: `O hook segura bem (${P(a.v3s / a.imp)} assistem 3 s), mas só ${P(a.vp75 / a.v3s)} chegam a 75% do vídeo.`,
        todo: "Mantenha o hook e encurte o body: prova e oferta mais cedo, menos explicação." });
    } else if (ctr != null && a.imp >= 2000 && ctr < 0.008) {
      out.push({ area: "Criativo", tone: "warn", title: `Gancho fraco em "${adName(a)}"`, link,
        why: `CTR de ${P(ctr)} em ${a.imp.toLocaleString("pt-BR")} impressões (bom é acima de 1,2%).`,
        todo: "Troque o começo do vídeo ou a imagem: mostre o resultado ou a dor logo de cara." });
    }
    if (con != null && a.clicks >= 50 && con < 0.6) {
      out.push({ area: "Página", tone: "warn", title: `Visitas perdidas em "${adName(a)}"`, link,
        why: `Só ${P(con)} dos cliques viram visita na página.`,
        todo: "Página lenta ou pesada no celular. Reduza imagens e scripts e teste a velocidade." });
    }
    if (icr != null && a.lpv >= 60 && ctr >= 0.012 && icr < 0.04) {
      out.push({ area: "Página", tone: "warn", title: `"${adName(a)}" atrai, mas não leva ao checkout`, link,
        why: `CTR bom (${P(ctr)}), mas só ${P(icr)} das visitas iniciam o checkout.`,
        todo: "A página não cumpre o que o anúncio promete. Repita a promessa do anúncio no topo da página e mostre preço e frete cedo." });
    }
  }

  // ---------- Escala por campanha ----------
  const camps = new Map();
  for (const a of ads) {
    const k = a.campaign_id; if (!k) continue;
    if (!camps.has(k)) camps.set(k, { id: k, utm: a.u_c, spend: 0, sales: 0, net: 0 });
    const c = camps.get(k); c.spend += a.spend; c.sales += a.sales; c.net += a.net || 0; c.utm ||= a.u_c;
  }
  for (const c of camps.values()) {
    const be = beOf(c.id), profit = c.net - c.spend;
    if (be && c.spend >= be * 3 && profit < 0 && (c.sales === 0 || c.spend / c.sales > be * 1.5)) {
      out.push({ area: "Escala", tone: "bad", title: `Cortar "${campName(c.id, c.utm)}"`, link: `/trafego?nivel=campanhas`,
        why: `${c.sales ? `${c.sales} venda(s) a ${brl(c.spend / c.sales)} cada` : "Nenhuma venda"}, com equilíbrio em ${brl(be)}. Prejuízo de ${brl(-profit)} no período.`,
        todo: "Pause ou baixe o orçamento pela metade. Antes de testar de novo, troque o ângulo do criativo ou a promessa da página." });
      continue;
    }
    if (!be || c.sales < 3 || !c.spend) continue;
    const cpa = c.spend / c.sales;
    if (cpa <= be * 0.7 && profit > 0 && cur.profit > 0) {
      out.push({ area: "Escala", tone: "good", title: `Escalar "${campName(c.id, c.utm)}"`, link: `/trafego?nivel=campanhas`,
        why: `${c.sales} vendas a ${brl(cpa)} cada, bem abaixo do equilíbrio (${brl(be)}), com lucro de ${brl(profit)}.`,
        todo: "Suba o orçamento em 20% hoje e de novo em 48 h se o custo por venda se mantiver." });
    }
  }

  // ---------- Checkout e gateway ----------
  if (cur.ic >= 30 && cur.created / cur.ic < 0.3) {
    out.push({ area: "Checkout", tone: "warn", title: "O checkout perde muita gente", link: "/vendas",
      why: `${cur.ic} pessoas iniciaram o checkout e só ${cur.created} geraram pedido (${P(cur.created / cur.ic)}).`,
      todo: "Peça menos dados, mostre frete e prazo antes de pedir o CEP e deixe o botão de pagar visível sem rolar." });
  }
  for (const g of conv.gateway) {
    if (g.method === "pix" && g.n >= 15 && g.rate < 0.55) {
      out.push({ area: "Gateway", tone: "warn", title: "Muitos Pix gerados e não pagos", link: "/vendas?status=pending",
        why: `Só ${P(g.rate)} dos ${g.n} Pix gerados foram pagos.`,
        todo: "Chame no WhatsApp nos primeiros 15 minutos (aba Geral › Recuperar Pix) e confira se o QR Code aparece rápido no celular." });
    }
    if (g.method === "card" && g.n >= 10 && g.rate < 0.6) {
      out.push({ area: "Gateway", tone: "warn", title: "Muitos cartões recusados", link: "/vendas?status=refused",
        why: `Só ${P(g.rate)} dos ${g.n} pagamentos com cartão foram aprovados.`,
        todo: "Ofereça Pix com desconto no erro do cartão e veja com o gateway se o antifraude está rígido demais." });
    }
  }

  // ---------- Order bump ----------
  for (const b of conv.bumps) {
    if (b.base < 20) continue;
    if (b.rate < 0.08) out.push({ area: "Order bump", tone: "warn", title: `Trocar o order bump "${b.name}"`, link: "/ofertas",
      why: `Só ${P(b.rate)} dos ${b.base} compradores levaram junto.`,
      todo: "Troque por um item mais barato e que complete o principal (até ~30% do preço dele), com foto e uma frase de benefício." });
    else if (b.rate >= 0.4) out.push({ area: "Order bump", tone: "good", title: `"${b.name}" vende muito como bump`, link: "/ofertas",
      why: `${P(b.rate)} dos compradores levam junto.`,
      todo: "Teste um preço maior ou um segundo order bump." });
  }
  // ---------- Upsell ----------
  for (const u of conv.ups) {
    if (u.base < 20) continue;
    if (u.rate < 0.05) out.push({ area: "Upsell", tone: "warn", title: `Trocar o upsell "${u.name}"`, link: "/ofertas",
      why: `Só ${P(u.rate)} dos ${u.base} compradores aceitaram.`,
      todo: "Ofereça algo que use junto com o que acabou de comprar, com desconto claro e um clique para aceitar." });
    else if (u.rate >= 0.25) out.push({ area: "Upsell", tone: "good", title: `Upsell "${u.name}" converte bem`, link: "/ofertas",
      why: `${P(u.rate)} dos compradores aceitaram.`,
      todo: "Teste um preço maior ou um segundo upsell depois deste." });
  }
  // Ofertas sem bump ou sem upsell
  for (const o of offers) {
    const buyers = o._buyers || 0;
    if (buyers < 20) continue;
    if (!conv.bumps.some((b) => b.offer_id === o.id)) out.push({ area: "Order bump", tone: "warn", title: `"${o.name}" não tem order bump vendendo`, link: "/ofertas",
      why: `${buyers} vendas no período e nenhum order bump.`, todo: "Coloque um order bump no checkout: é o jeito mais barato de subir o ticket." });
    if (!conv.ups.some((u) => u.offer_id === o.id)) out.push({ area: "Upsell", tone: "warn", title: `"${o.name}" não tem upsell vendendo`, link: "/ofertas",
      why: `${buyers} vendas no período e nenhum upsell.`, todo: "Coloque uma oferta de um clique depois da compra." });
  }

  const rank = { bad: 0, warn: 1, good: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
