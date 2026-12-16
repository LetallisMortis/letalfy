# Dados de mentira para ver o painel localmente.
#   python3 test/seed.py /tmp/seed.sql /tmp/orders.json
#   (aplique o SQL no D1 local e depois mande os pedidos com: node test/post_orders.mjs /tmp/orders.json http://127.0.0.1:8787)
# Os pedidos passam pela API de verdade: o painel tem que descobrir sozinho oferta, principal, order bump e upsell.
import json, random, sys, datetime as dt
random.seed(7)
today = (dt.datetime.now(dt.UTC).replace(tzinfo=None) - dt.timedelta(hours=3)).date()
q = lambda v: "NULL" if v is None else (str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
iso = lambda t: t.strftime('%Y-%m-%dT%H:%M:%S.000Z')
out = ["DELETE FROM meta_insights; DELETE FROM meta_entities; DELETE FROM orders; DELETE FROM order_items; DELETE FROM products; DELETE FROM offers; DELETE FROM expenses; DELETE FROM health; DELETE FROM visits; DELETE FROM bot_hits;"]

# Duas lojas/checkouts diferentes, cada uma com principal, bump e upsell próprios
STORES = {
  "LojaCasa": {"main": [("Kit Jogo de Cama Casal", [8990, 9790])], "bump": [("Par de fronhas extra", 1990), ("Protetor de colchão", 2990)],
               "upsell": ("Kit 4 travesseiros", 4990), "pix": 0.85},
  "CursoDigital": {"main": [("Curso Confeitaria Lucrativa", [2700])], "bump": [("Planilha de precificação", 990)],
                   "upsell": ("Mentoria em grupo - oferta especial", 9700), "pix": 0.6},
}
camps = [
  ("120200000000001", "[CASA] CBO | Jogo de cama | Aberto", "LojaCasa", 30000, [("presente_pergunta_v1", 1.0), ("dor_coluna_v2", 0.7), ("antes_depois_img", 0.45)]),
  ("120200000000002", "[CASA] ABO | Teste ângulos", "LojaCasa", 12000, [("promo_frete_v1", 0.5), ("luxo_hotel_carrossel", 0.15)]),
  ("120200000000003", "[CONFEITARIA] CBO | Renda extra", "CursoDigital", 9000, [("renda_extra_v1", 0.6), ("bolo_vitrine_img", 0.3)]),
]
ad_meta, n = [], 0
for cid, cname, store, budget, ads in camps:
  out.append(f"INSERT INTO meta_entities (id,level,account_id,name,status,effective_status,daily_budget_cents) VALUES ({q(cid)},'campaign','1510141157943801',{q(cname)},'ACTIVE',{q('PAUSED' if 'ABO' in cname else 'ACTIVE')},{budget});")
  sid = cid[:-3] + "1" + cid[-2:]
  out.append(f"INSERT INTO meta_entities (id,level,account_id,campaign_id,name,status,effective_status) VALUES ({q(sid)},'adset','1510141157943801',{q(cid)},'Mulheres 30-55 aberto','ACTIVE','ACTIVE');")
  for name, quality in ads:
    n += 1; aid = f"1202000000099{n:02d}"
    out.append(f"INSERT INTO meta_entities (id,level,account_id,campaign_id,adset_id,name,status,effective_status,creative_id) VALUES ({q(aid)},'ad','1510141157943801',{q(cid)},{q(sid)},{q(name)},'ACTIVE',{q('ACTIVE' if quality > 0.3 else 'PAUSED')},{q('cr'+str(n))});")
    ad_meta.append((aid, name, sid, cid, cname, store, quality, budget / len(ads)))

orders, oid = [], 0
for back in range(20, -1, -1):
  d = today - dt.timedelta(days=back)
  for aid, aname, sid, cid, cname, store, qual, bud in ad_meta:
    S = STORES[store]
    spend = int(bud * random.uniform(0.7, 1.15) * (0.4 if back == 0 else 1))
    imp = int(spend / 100 / random.uniform(28, 45) * 1000)
    ctr = 0.018 * (0.4 + qual) * (0.6 if (aid.endswith("01") and back < 3) else 1)
    clicks = int(imp * ctr); lpv = int(clicks * (0.72 if qual > 0.2 else 0.5)); ic = int(lpv * 0.11 * (0.4 + qual))
    out.append(f"INSERT INTO meta_insights (date,ad_id,account_id,campaign_id,adset_id,spend_cents,spend_raw,currency,impressions,link_clicks,lpv,ic) VALUES ({q(str(d))},{q(aid)},'1510141157943801',{q(cid)},{q(sid)},{spend},{spend/100},'BRL',{imp},{clicks},{lpv},{ic});")
    for _ in range(ic):
      if random.random() > 0.55: continue
      oid += 1
      ts = dt.datetime.combine(d, dt.time(random.choice([9,10,11,12,13,14,15,18,19,20,20,21,21,22,23]), random.randint(0, 59))) + dt.timedelta(hours=3)
      method = random.choices(["pix", "credit_card"], [S["pix"], 1 - S["pix"]])[0]
      st = random.choices(["paid", "waiting_payment", "refused"], [0.62 + qual * 0.1, 0.33, 0.05])[0] if method == "pix" else random.choices(["paid", "refused"], [0.75, 0.25])[0]
      if back > 1 and st == "waiting_payment": st = random.choice(["waiting_payment", "waiting_payment", "paid"])
      mname, prices = random.choice(S["main"])
      items = [{"id": mname.lower().replace(" ", "-"), "name": mname, "quantity": 1, "priceInCents": random.choice(prices)}]
      for bname, bprice in S["bump"]:
        if random.random() < 0.3: items.append({"id": bname.lower().replace(" ", "-"), "name": bname, "quantity": 1, "priceInCents": bprice})
      direct = random.random() < 0.85
      tp = {"utm_source": "FB", "utm_campaign": f"{cname}|{cid}", "utm_medium": f"Mulheres 30-55 aberto|{sid}", "utm_content": f"{aname}|{aid}", "utm_term": "Instagram_Feed"} if direct else {}
      email = f"c{oid}@x.test"
      pend = st == "waiting_payment" and back < 7
      cust = {"email": email, "name": random.choice(["Maria Silva", "Ana Paula", "Cláudia Souza", "Rosana Lima"]), "phone": "11999990000"}
      orders.append({"orderId": f"seed-{oid}", "platform": store, "paymentMethod": method, "status": st, "createdAt": iso(ts),
                     "approvedDate": iso(ts + dt.timedelta(minutes=2)) if st == "paid" else None, "customer": cust,
                     "products": items, "trackingParameters": tp, "commission": {"totalPriceInCents": sum(i["priceInCents"] for i in items)}})
      # Upsell em pedido separado, poucos minutos depois, sem dizer que é upsell (o painel tem que descobrir)
      if st == "paid" and random.random() < (0.22 if store == "LojaCasa" else 0.08):
        oid += 1; uname, uprice = S["upsell"]
        orders.append({"orderId": f"seed-{oid}", "platform": store, "paymentMethod": method, "status": "paid", "createdAt": iso(ts + dt.timedelta(minutes=4)),
                       "approvedDate": iso(ts + dt.timedelta(minutes=5)), "customer": cust,
                       "products": [{"id": "up1", "name": uname, "quantity": 1, "priceInCents": uprice}], "trackingParameters": {}, "commission": {"totalPriceInCents": uprice}})

now = iso(dt.datetime.now(dt.UTC).replace(tzinfo=None))
out.append(f"INSERT INTO health VALUES ('meta_sync',1,'1 conta(s), 147 linhas',{q(now)}),('fx',1,'5.7780 (yahoo)',{q(now)});")
out.append(f"INSERT INTO expenses (name,amount_cents,kind,date) VALUES ('Ferramentas (domínio, apps)',15000,'fixa','2026-11-01'),('Criativos com editor',30000,'avulsa',{q(str(today - dt.timedelta(days=3)))});")
out.append(f"INSERT INTO bot_hits VALUES ({q(str(today))},'asn',37),({q(str(today))},'ua',12),({q(str(today))},'burst',8);")
out.append("INSERT INTO settings (key,value) VALUES ('tax_pct','6'),('gw_pct','3.99'),('gw_fixed_cents','100') ON CONFLICT(key) DO UPDATE SET value=excluded.value;")
open(sys.argv[1], "w").write("\n".join(out))
json.dump(orders, open(sys.argv[2], "w"))
print(f"{len(orders)} pedidos")
