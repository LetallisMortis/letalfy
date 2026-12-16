-- Ofertas e produtos descobertos sozinhos a partir das vendas (sem configurar nada por oferta)

-- Oferta criada sozinha para cada loja/checkout que manda vendas (campo "platform" do webhook)
ALTER TABLE offers ADD COLUMN platform TEXT;
ALTER TABLE offers ADD COLUMN hosts TEXT NOT NULL DEFAULT '';   -- domínios da página, aprendidos pelas visitas
CREATE UNIQUE INDEX offers_platform ON offers(platform);

-- Catálogo de produtos: um por nome dentro de cada loja
CREATE TABLE products (
  key TEXT PRIMARY KEY,                    -- plataforma:nome
  platform TEXT NOT NULL,
  name TEXT NOT NULL,
  offer_id INTEGER,                        -- oferta escolhida pelo usuário (vazio = a da loja)
  role TEXT NOT NULL DEFAULT 'main',       -- main | bump | upsell | gift (última detecção)
  role_locked INTEGER NOT NULL DEFAULT 0,  -- 1 = o usuário escolheu o papel
  cost_cents INTEGER,                      -- custo por unidade (produto + frete)
  last_price_cents INTEGER,
  first_seen TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE order_items ADD COLUMN product_key TEXT;
CREATE INDEX order_items_product ON order_items(product_key);

-- Resultado de cada pedido já descontado (refeito quando custos ou taxas mudam)
ALTER TABLE orders ADD COLUMN parent_id TEXT;                        -- pedido principal de um upsell
ALTER TABLE orders ADD COLUMN fee_est_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN cost_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN margin_cents INTEGER NOT NULL DEFAULT 0; -- bruto − taxa − custo − imposto
CREATE INDEX orders_email_created ON orders(email, created_at);
