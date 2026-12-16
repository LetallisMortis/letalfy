-- Pixels (igual à Utmify: ID do pixel + token da API de Conversões, o painel gera o script)
CREATE TABLE pixels (
  id TEXT PRIMARY KEY,                       -- id curto usado no script /p/<id>.js
  name TEXT NOT NULL,
  pixel_id TEXT NOT NULL,
  token_enc TEXT,                            -- token da API de Conversões, criptografado (AES-GCM)
  offer_id INTEGER,                          -- só vendas desta oferta (vazio = todas)
  products TEXT NOT NULL DEFAULT '',         -- só vendas com estes produtos (vazio = todos)
  browser_pixel INTEGER NOT NULL DEFAULT 1,  -- carrega o Pixel no navegador também
  ic_mode TEXT NOT NULL DEFAULT 'auto',      -- off | auto | text
  ic_texts TEXT NOT NULL DEFAULT '',         -- textos do botão de compra
  checkout_urls TEXT NOT NULL DEFAULT 'checkout',
  purchase_mode TEXT NOT NULL DEFAULT 'approved', -- approved | approved_pending
  value_mode TEXT NOT NULL DEFAULT 'gross',  -- gross (valor da venda) | net (comissão)
  send_ip INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Contagem de eventos enviados por pixel e dia
CREATE TABLE pixel_log (
  day TEXT NOT NULL,
  pixel TEXT NOT NULL,
  event TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  err INTEGER NOT NULL DEFAULT 0,
  value_cents INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  PRIMARY KEY (day, pixel, event)
);

-- Garante um Purchase por pedido e pixel
CREATE TABLE capi_sent (
  pixel TEXT NOT NULL,
  order_id TEXT NOT NULL,
  event TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (pixel, order_id, event)
);

-- Credenciais de API para os checkouts mandarem vendas (como na Utmify: header x-api-token)
CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);

-- Navegador da visita, para a API de Conversões casar a compra com a pessoa
ALTER TABLE visits ADD COLUMN ua TEXT;
