-- Despesas do Financeiro (fixas por mês ou avulsas)
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'avulsa',   -- fixa | avulsa
  date TEXT NOT NULL,                    -- YYYY-MM-DD (fixa: vale todo mês a partir dessa data)
  offer_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Histórico de orçamento (para aprender qual orçamento funciona)
CREATE TABLE budget_history (
  entity_id TEXT NOT NULL,
  level TEXT NOT NULL,
  at TEXT NOT NULL,
  daily_budget_cents INTEGER,
  status TEXT,
  PRIMARY KEY (entity_id, at)
);
CREATE INDEX budget_history_entity ON budget_history(entity_id, at);
