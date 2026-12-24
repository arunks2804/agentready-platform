CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  brand_name TEXT NOT NULL,
  accent TEXT NOT NULL DEFAULT 'indigo',
  languages TEXT NOT NULL DEFAULT 'en',
  reply_to TEXT NOT NULL DEFAULT '',
  footer TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);
CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL,
  method TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL CHECK (status IN ('authorised', 'settled', 'refunded')),
  created_at TEXT NOT NULL,
  settled_at TEXT
);
CREATE TABLE receipts (
  id INTEGER PRIMARY KEY,
  payment_id INTEGER NOT NULL REFERENCES payments(id),
  number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  language TEXT NOT NULL,
  sent_to TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  opened_at TEXT
);
CREATE INDEX receipts_by_status ON receipts (status, created_at);
