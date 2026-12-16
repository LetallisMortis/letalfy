# Dados de mentira para ver o painel localmente.
#   python3 test/seed.py /tmp/seed.sql /tmp/orders.json
#   (aplique o SQL no D1 local e depois mande os pedidos com: node test/post_orders.mjs /tmp/orders.json http://127.0.0.1:8787)
# Os pedidos passam pela API de verdade: o painel tem que descobrir sozinho oferta, principal, order bump e upsell.
import json, random, sys, datetime as dt
random.seed(7)
today = (dt.datetime.now(dt.UTC).replace(tzinfo=None) - dt.timedelta(hours=3)).date()
q = lambda v: "NULL" if v is None else (str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
iso = lambda t: t.strftime('%Y-%m-%dT%H:%M:%S.000Z')
out = ["DELETE FROM meta_insights; DELETE FROM meta_entities; DELETE FROM orders; DELETE FROM order_items; DELETE FROM products; DELETE FROM offers; DELETE FROM expenses; DELETE FROM health; DELETE FROM visits; DELETE FROM bot_hits; DELETE FROM meta_breakdowns;"]

# Duas lojas/checkouts diferentes, cada uma com principal, bump e upsell próprios
STORES = {
  "LojaCasa": {"main": [("Kit Jogo de Cama Casal", [8990, 9790])], "bump": [("Par de fronhas extra", 1990), ("Protetor de colchão", 2990)],
               "upsell": ("Kit 4 travesseiros", 4990), "pix": 0.85},
  "CursoDigital": {"main": [("Curso Confeitaria Lucrativa", [2700])], "bump": [("Planilha de precificação", 990)],
                   "upsell": ("Mentoria em grupo - oferta especial", 9700), "pix": 0.6},
}
camps = [
  ("120200000000001", "[CASA] CBO | Jogo de cama | Aberto", "LojaCasa", 30000, [("H1 | B1 | presente", 1.0), ("H2 | B1", 0.7), ("H1 | B2", 0.45)]),
  ("120200000000002", "[CASA] ABO | Teste ângulos", "LojaCasa", 12000, [("H3 | B2", 0.5), ("H3 | B1", 0.15)]),
  ("120200000000003", "[CONFEITARIA] CBO | Renda extra", "CursoDigital", 9000, [("H4 | B3 | renda", 0.6), ("H5 | B3", 0.3)]),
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

BREAK = {
  "age_gender": [("25-34","female",1.2,0.7),("35-44","female",2.0,1.4),("45-54","female",1.6,1.3),("55-64","female",0.8,0.9),("25-34","male",0.6,0.2),("35-44","male",0.5,0.3),("65+","female",0.3,0.5)],
  "region": [("Sao Paulo (state)","",3,1.1),("Minas Gerais","",1.5,1.2),("Rio de Janeiro (state)","",1.4,0.8),("Bahia","",0.9,0.5),("Parana","",0.8,1.3),("Rio Grande do Sul","",0.8,1.1),("Pernambuco","",0.5,0.4)],
  "placement": [("instagram","instagram_reels",2.5,1.2),("facebook","feed",2.0,1.3),("instagram","feed",1.2,1.0),("instagram","instagram_stories",1.0,0.6),("audience_network","an_classic",0.6,0.0),("facebook","marketplace",0.4,0.3)],
}
orders, oid = [], 0
for back in range(20, -1, -1):
  d = today - dt.timedelta(days=back)
  for aid, aname, sid, cid, cname, store, qual, bud in ad_meta:
    S = STORES[store]
    spend = int(bud * random.uniform(0.7, 1.15) * (0.4 if back == 0 else 1))
    imp = int(spend / 100 / random.uniform(28, 45) * 1000)
    ctr = 0.018 * (0.4 + qual) * (0.6 if (aid.endswith("01") and back < 3) else 1)
    clicks = int(imp * ctr); lpv = int(clicks * (0.72 if qual > 0.2 else 0.5)); ic = int(lpv * 0.11 * (0.4 + qual))
    # Público: mesmo gasto aberto por idade/sexo, estado e posicionamento
    pur_meta = max(0, int(ic * 0.5))
    for kind, segs in BREAK.items():
      tw = sum(w for _, _, w, _ in segs)
      for k1, k2, w, conv in segs:
        sp = int(spend * w / tw); pu = int(round(pur_meta * w * conv / tw)) if random.random() < 0.9 else 0
        out.append(f"INSERT OR REPLACE INTO meta_breakdowns (date,ad_id,kind,k1,k2,account_id,campaign_id,spend_cents,impressions,link_clicks,ic,purchases) VALUES ({q(str(d))},{q(aid)},{q(kind)},{q(k1)},{q(k2)},'1510141157943801',{q(cid)},{sp},{int(imp*w/tw)},{int(clicks*w/tw)},{int(ic*w/tw)},{pu});")
    HR = {"H1": 0.36, "H2": 0.24, "H3": 0.15, "H4": 0.31, "H5": 0.22}; BR = {"B1": 0.12, "B2": 0.06, "B3": 0.10}
    hk, bd = aname.split(" | ")[0], aname.split(" | ")[1]
    v3 = int(imp * HR[hk] * random.uniform(0.9, 1.1)); v75 = int(v3 * BR[bd] * random.uniform(0.85, 1.15))
    out.append(f"INSERT INTO meta_insights (date,ad_id,account_id,campaign_id,adset_id,spend_cents,spend_raw,currency,impressions,link_clicks,lpv,ic,v3s,vthru,vp25,vp50,vp75,vp100) VALUES ({q(str(d))},{q(aid)},'1510141157943801',{q(cid)},{q(sid)},{spend},{spend/100},'BRL',{imp},{clicks},{lpv},{ic},{v3},{int(v75*1.4)},{int(v3*0.55)},{int(v3*0.3)},{v75},{int(v75*0.6)});")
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
ufs = ["SP"]*6 + ["MG"]*3 + ["RJ"]*2 + ["PR","RS","BA","PE","SC"]
uas = ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"]*4 + ["Mozilla/5.0 (Linux; Android 14)"]*5 + ["Mozilla/5.0 (Windows NT 10.0)"]
v = []
for o in orders:
  vid = "v" + o["orderId"].replace("-", "")
  v.append(f"INSERT OR IGNORE INTO visits (visitor_id,first_at,last_at,country,region,ua,pageviews) VALUES ({q(vid)},{q(o['createdAt'])},{q(o['createdAt'])},'BR',{q(random.choice(ufs))},{q(random.choice(uas))},1);")
  v.append(f"UPDATE orders SET visitor_id={q(vid)} WHERE id LIKE {q('%:' + o['orderId'])} AND visitor_id IS NULL;")
open(sys.argv[1].replace(".sql", "_visits.sql"), "w").write("\n".join(v))
json.dump(orders, open(sys.argv[2], "w"))
print(f"{len(orders)} pedidos")
