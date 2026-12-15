-- Ofertas: separam vendas e gasto por oferta
CREATE TABLE offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  product_keywords TEXT NOT NULL DEFAULT '',   -- separadas por vírgula; casam com nome/id dos produtos do pedido
  campaign_keywords TEXT NOT NULL DEFAULT '',  -- casam com nome da campanha no Meta
  main_keywords TEXT NOT NULL DEFAULT '',      -- produtos que contam como "venda principal"
  product_cost_pct REAL NOT NULL DEFAULT 0,    -- custo do produto + frete em % do faturamento
  tax_pct REAL NOT NULL DEFAULT 0,
  refund_pct REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Pedidos (uma linha por pedido do checkout)
CREATE TABLE orders (
  id TEXT PRIMARY KEY,                 -- <plataforma>:<id do pedido>
  platform TEXT NOT NULL,
  offer_id INTEGER,
  status TEXT NOT NULL,                -- approved | pending | refused | refunded | chargeback
  method TEXT,                         -- pix | card | boleto | other
  gross_cents INTEGER NOT NULL DEFAULT 0,
  fee_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'main',   -- main | upsell
  created_at TEXT NOT NULL,
  approved_at TEXT,
  refunded_at TEXT,
  email TEXT,
  name TEXT,                           -- só em pedido não pago (recuperação de Pix), apagado em 7 dias
  phone TEXT,
  utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, utm_term TEXT, src TEXT, sck TEXT,
  campaign_id TEXT, adset_id TEXT, ad_id TEXT,
  fbc TEXT, fbp TEXT, visitor_id TEXT,
  attribution TEXT,                    -- direct | inherited | visit | none
  is_test INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX orders_created ON orders(created_at);
CREATE INDEX orders_ad ON orders(ad_id);
CREATE INDEX orders_email ON orders(email);
CREATE INDEX orders_status ON orders(status);

CREATE TABLE order_items (
  order_id TEXT NOT NULL,
  product_id TEXT,
  name TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  price_cents INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'main'    -- main | bump | upsell
);
CREATE INDEX order_items_order ON order_items(order_id);

-- Avisos de webhook já processados (ignora repetidos)
CREATE TABLE webhook_seen (
  hash TEXT PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Visitantes da página
CREATE TABLE visits (
  visitor_id TEXT PRIMARY KEY,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  host TEXT,
  landing TEXT,
  referrer TEXT,
  fbclid TEXT, fbp TEXT, fbc TEXT,
  utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, utm_term TEXT,
  campaign_id TEXT, adset_id TEXT, ad_id TEXT,
  country TEXT, region TEXT,
  pageviews INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX visits_fbclid ON visits(fbclid);
CREATE INDEX visits_fbp ON visits(fbp);
CREATE INDEX visits_ad ON visits(ad_id, first_at);

-- Eventos da página (passos da jornada)
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  name TEXT NOT NULL,
  event_id TEXT,
  host TEXT,
  path TEXT,
  ad_id TEXT,
  source TEXT,                         -- ad | instagram | facebook | direct | other
  at TEXT NOT NULL,
  capi INTEGER                         -- 1 enviado, 0 erro, NULL não enviado
);
CREATE INDEX events_visitor ON events(visitor_id, at);
CREATE INDEX events_at ON events(at);

-- Acessos filtrados (robôs, rede do Meta, rajadas)
CREATE TABLE bot_hits (
  day TEXT NOT NULL,
  reason TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, reason)
);

-- Meta: métricas por anúncio por dia
CREATE TABLE meta_insights (
  date TEXT NOT NULL,
  ad_id TEXT NOT NULL,
  account_id TEXT,
  campaign_id TEXT, adset_id TEXT,
  spend_cents INTEGER NOT NULL DEFAULT 0,     -- já convertido para BRL
  spend_raw REAL NOT NULL DEFAULT 0,          -- na moeda da conta
  currency TEXT,
  impressions INTEGER NOT NULL DEFAULT 0,
  link_clicks INTEGER NOT NULL DEFAULT 0,
  lpv INTEGER NOT NULL DEFAULT 0,
  ic INTEGER NOT NULL DEFAULT 0,
  purchases INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (date, ad_id)
);
CREATE INDEX meta_insights_campaign ON meta_insights(campaign_id, date);

-- Meta: nomes, status, miniatura, orçamento
CREATE TABLE meta_entities (
  id TEXT PRIMARY KEY,
  level TEXT NOT NULL,                  -- campaign | adset | ad
  account_id TEXT,
  campaign_id TEXT, adset_id TEXT,
  name TEXT,
  status TEXT, effective_status TEXT,
  daily_budget_cents INTEGER,
  thumb TEXT,
  creative_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Cotação do dólar
CREATE TABLE fx (
  pair TEXT PRIMARY KEY,                -- USDBRL
  rate REAL NOT NULL,
  source TEXT NOT NULL,
  at TEXT NOT NULL
);

-- Configurações e status de cada conexão
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE health (
  key TEXT PRIMARY KEY,                 -- meta_sync | fx | capi:<pixel> | webhook:<plataforma>
  ok INTEGER NOT NULL,
  detail TEXT,
  at TEXT NOT NULL
);
