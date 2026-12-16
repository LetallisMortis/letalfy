-- Público: resultado do Meta aberto por idade/sexo, estado e posicionamento
CREATE TABLE meta_breakdowns (
  date TEXT NOT NULL,
  ad_id TEXT NOT NULL,
  kind TEXT NOT NULL,            -- age_gender | region | placement
  k1 TEXT NOT NULL DEFAULT '',   -- idade | estado | plataforma
  k2 TEXT NOT NULL DEFAULT '',   -- sexo | — | posição
  account_id TEXT,
  campaign_id TEXT,
  spend_cents INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  link_clicks INTEGER NOT NULL DEFAULT 0,
  ic INTEGER NOT NULL DEFAULT 0,
  purchases INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (date, ad_id, kind, k1, k2)
);
CREATE INDEX meta_breakdowns_kind ON meta_breakdowns(kind, date);

-- Vídeo: quantos assistiram 3 s (gancho), ThruPlay e até 25/50/75/100% (corpo)
ALTER TABLE meta_insights ADD COLUMN v3s INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta_insights ADD COLUMN vthru INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta_insights ADD COLUMN vp25 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta_insights ADD COLUMN vp50 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta_insights ADD COLUMN vp75 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meta_insights ADD COLUMN vp100 INTEGER NOT NULL DEFAULT 0;
