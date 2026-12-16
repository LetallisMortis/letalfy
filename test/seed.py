# Gera dados de mentira para ver o painel localmente: python3 test/seed.py > /tmp/seed.sql
import random, datetime as dt
random.seed(7)
today = (dt.datetime.now(dt.UTC).replace(tzinfo=None) - dt.timedelta(hours=3)).date()
out = ["DELETE FROM meta_insights; DELETE FROM meta_entities; DELETE FROM orders; DELETE FROM order_items; DELETE FROM offers; DELETE FROM expenses; DELETE FROM health; DELETE FROM visits; DELETE FROM bot_hits;"]
q = lambda v: "NULL" if v is None else (str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'")
out.append("INSERT INTO offers (id,name,product_keywords,campaign_keywords,main_keywords,product_cost_pct,tax_pct,refund_pct) VALUES (1,'Cobre-leito','kit,upsell,fronha','cobre,gemini','kit cobre leito',28,6,3),(2,'Biblioteca de costura','costura,moldes','costura','biblioteca',0,6,5);")
camps = [
  ("120200000000001", "(C.A3) COBRE LEITO GEMINI V5 | TESTE 1", 1, 30000, [("presente_pergunta_video_v1", 1.0), ("presente_dor_video_v2", 0.7), ("conforto_antesdepois_img_v1", 0.45)]),
  ("120200000000002", "(C.A3) COBRE LEITO ABO | TESTE 2", 1, 15000, [("promo_oferta_video_v1", 0.55), ("luxo_quarto_carrossel_v1", 0.25)]),
  ("120200000000003", "COSTURA LOWTICKET | TESTE 1", 2, 8000, [("renda_extra_video_v1", 0.35), ("hobby_maquina_img_v2", 0.2)]),
]
ad_meta = []
n = 0
for cid, cname, off, budget, ads in camps:
  out.append(f"INSERT INTO meta_entities (id,level,account_id,name,status,effective_status,daily_budget_cents) VALUES ({q(cid)},'campaign','1510141157943801',{q(cname)},'ACTIVE',{q('PAUSED' if 'ABO' in cname else 'ACTIVE')},{budget});")
  sid = cid[:-3] + "1" + cid[-2:]
  out.append(f"INSERT INTO meta_entities (id,level,account_id,campaign_id,name,status,effective_status) VALUES ({q(sid)},'adset','1510141157943801',{q(cid)},'Público aberto 30-55 F','ACTIVE','ACTIVE');")
  for name, quality in ads:
    n += 1; aid = f"1202000000099{n:02d}"
    out.append(f"INSERT INTO meta_entities (id,level,account_id,campaign_id,adset_id,name,status,effective_status,creative_id) VALUES ({q(aid)},'ad','1510141157943801',{q(cid)},{q(sid)},{q(name)},'ACTIVE',{q('ACTIVE' if quality > 0.3 else 'PAUSED')},{q('cr'+str(n))});")
    ad_meta.append((aid, sid, cid, off, quality, budget / len(ads)))
oid = 0
for back in range(20, -1, -1):
  d = today - dt.timedelta(days=back)
  for aid, sid, cid, off, qual, bud in ad_meta:
    spend = int(bud * random.uniform(0.7, 1.15) * (0.4 if back == 0 else 1))
    imp = int(spend / 100 / random.uniform(28, 45) * 1000)
    ctr = 0.018 * (0.6 + qual) * (0.6 if (aid.endswith("01") and back < 3) else 1)
    clicks = int(imp * ctr); lpv = int(clicks * 0.72); ic = int(lpv * 0.11 * (0.5 + qual))
    out.append(f"INSERT INTO meta_insights (date,ad_id,account_id,campaign_id,adset_id,spend_cents,spend_raw,currency,impressions,link_clicks,lpv,ic) VALUES ({q(str(d))},{q(aid)},'1510141157943801',{q(cid)},{q(sid)},{spend},{spend/100},'BRL',{imp},{clicks},{lpv},{ic});")
    for _ in range(ic):
      if random.random() > 0.55: continue
      oid += 1
      ts = dt.datetime.combine(d, dt.time(random.choice([9,10,11,12,13,14,15,18,19,20,20,21,21,22,23]), random.randint(0,59))) + dt.timedelta(hours=3)
      st = random.choices(["approved", "pending", "refused"], [0.62 + qual*0.1, 0.33, 0.05])[0]
      if back > 1 and st == "pending": st = random.choice(["pending", "pending", "approved"])
      if off == 1:
        price = random.choice([5789, 6789, 7790]); items = [("Kit Cobre Leito Queen", "main", price)]
        if random.random() < 0.35: items.append(("Fronhas extras", "bump", 1890))
      else:
        price = 1990; items = [("Biblioteca de Moldes", "main", price)]
        if random.random() < 0.3: items.append(("Pack 50 projetos", "bump", 990))
      gross = sum(i[2] for i in items); fee = int(gross * 0.0399) + 50
      attr = random.choices(["direct", "visit", "none"], [0.78, 0.15, 0.07])[0]
      a, s_, c = (aid, sid, cid) if attr != "none" else (None, None, None)
      pend = st == "pending" and back < 7
      out.append(f"INSERT INTO orders (id,platform,offer_id,status,method,gross_cents,fee_cents,net_cents,kind,created_at,email,name,phone,campaign_id,adset_id,ad_id,attribution) VALUES ('seed:{oid}','Seed',{off},{q(st)},{q(random.choices(['pix','card'],[0.85,0.15])[0])},{gross},{fee},{gross-fee},'main',{q(ts.strftime('%Y-%m-%dT%H:%M:%S.000Z'))},'c{oid}@x.test',{q(random.choice(['Maria Silva','Ana Paula','Cláudia Souza','Rosana Lima']) if pend else None)},{q('11999990000' if pend else None)},{q(c)},{q(s_)},{q(a)},{q(attr)});")
      for nm, role, pr in items:
        out.append(f"INSERT INTO order_items (order_id,name,qty,price_cents,role) VALUES ('seed:{oid}',{q(nm)},1,{pr},{q(role)});")
      if st == "approved" and off == 1 and random.random() < 0.22:
        oid += 1; up = 3990; f2 = int(up*0.0399)+50
        out.append(f"INSERT INTO orders (id,platform,offer_id,status,method,gross_cents,fee_cents,net_cents,kind,created_at,campaign_id,adset_id,ad_id,attribution) VALUES ('seed:{oid}','Seed',1,'approved','pix',{up},{f2},{up-f2},'upsell',{q((ts+dt.timedelta(minutes=4)).strftime('%Y-%m-%dT%H:%M:%S.000Z'))},{q(c)},{q(s_)},{q(a)},'inherited');")
        out.append(f"INSERT INTO order_items (order_id,name,qty,price_cents,role) VALUES ('seed:{oid}','4 travesseiros + 4 fronhas',1,{up},'upsell');")
now = dt.datetime.now(dt.UTC).replace(tzinfo=None).strftime('%Y-%m-%dT%H:%M:%S.000Z')
out.append(f"INSERT INTO health VALUES ('meta_sync',1,'1 conta(s), 147 linhas',{q(now)}),('fx',1,'5.7780 (yahoo)',{q(now)}),('webhook:BellaMaison',1,'ok',{q(now)}),('capi:1559361762633748:bellamaisoncasa.store',0,'Invalid OAuth access token',{q(now)});")
out.append(f"INSERT INTO expenses (name,amount_cents,kind,date) VALUES ('Ferramentas (domínio, apps)',15000,'fixa','2026-11-01'),('Criativos com editor',30000,'avulsa',{q(str(today - dt.timedelta(days=3)))});")
out.append(f"INSERT INTO bot_hits VALUES ({q(str(today))},'asn',37),({q(str(today))},'ua',12),({q(str(today))},'burst',8);")
out.append(f"INSERT INTO visits (visitor_id,first_at,last_at,pageviews) SELECT 'v'||id, created_at, created_at, 2 FROM orders;")
print("\n".join(out))
