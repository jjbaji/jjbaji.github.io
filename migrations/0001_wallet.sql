CREATE TABLE IF NOT EXISTS wallet_accounts (
  login TEXT PRIMARY KEY,
  balance INTEGER NOT NULL CHECK (typeof(balance) = 'integer' AND balance >= 0),
  legacy_imported INTEGER NOT NULL DEFAULT 0 CHECK (legacy_imported IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaign_balances (
  campaign_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  credits INTEGER NOT NULL CHECK (typeof(credits) = 'integer' AND credits BETWEEN 0 AND 1000000),
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_ledger (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('opening', 'earned', 'allocation')),
  amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer'),
  balance_after INTEGER,
  created_at TEXT NOT NULL,
  source_type TEXT,
  site_id TEXT,
  site_name TEXT,
  campaign_id TEXT,
  campaign_title TEXT,
  event_key TEXT,
  applied INTEGER NOT NULL DEFAULT 1 CHECK (applied IN (0, 1)),
  UNIQUE (login, event_key)
);

CREATE INDEX IF NOT EXISTS wallet_ledger_by_login_time
  ON wallet_ledger (login, created_at DESC);

CREATE TABLE IF NOT EXISTS track_events (
  event_key TEXT PRIMARY KEY,
  ledger_id TEXT NOT NULL,
  site_owner TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('click', 'impression')),
  reward INTEGER NOT NULL CHECK (typeof(reward) = 'integer' AND reward >= 0),
  site_id TEXT NOT NULL,
  site_name TEXT NOT NULL,
  campaign_id TEXT,
  campaign_title TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS track_events_by_created_at
  ON track_events (created_at);

CREATE TRIGGER IF NOT EXISTS track_event_validate
BEFORE INSERT ON track_events
WHEN NEW.event_type = 'impression'
BEGIN
  SELECT CASE
    WHEN NEW.campaign_id IS NULL
      THEN RAISE(ABORT, 'campaign_unavailable')
  END;
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM campaign_balances
      WHERE campaign_id = NEW.campaign_id
        AND status = 'active'
        AND credits > 0
    ) THEN RAISE(ABORT, 'campaign_unavailable')
  END;
END;

CREATE TRIGGER IF NOT EXISTS wallet_ledger_validate
BEFORE INSERT ON wallet_ledger
WHEN NEW.applied = 1
  AND (NEW.event_key IS NULL OR NOT EXISTS (
    SELECT 1 FROM wallet_ledger WHERE login = NEW.login AND event_key = NEW.event_key
  ))
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM wallet_accounts WHERE login = NEW.login)
      THEN RAISE(ABORT, 'wallet_missing')
  END;
  SELECT CASE
    WHEN NEW.kind = 'earned' AND NEW.amount < 0
      THEN RAISE(ABORT, 'invalid_earning_amount')
  END;
  SELECT CASE
    WHEN NEW.kind = 'allocation' AND NEW.amount >= 0
      THEN RAISE(ABORT, 'invalid_allocation_amount')
  END;
  SELECT CASE
    WHEN NEW.kind = 'allocation'
      AND (SELECT balance FROM wallet_accounts WHERE login = NEW.login) < -NEW.amount
      THEN RAISE(ABORT, 'wallet_insufficient')
  END;
  SELECT CASE
    WHEN NEW.kind = 'allocation'
      AND NOT EXISTS (
        SELECT 1 FROM campaign_balances
        WHERE campaign_id = NEW.campaign_id AND owner = NEW.login AND status = 'active'
      )
      THEN RAISE(ABORT, 'campaign_unavailable')
  END;
  SELECT CASE
    WHEN NEW.kind = 'allocation'
      AND (SELECT credits FROM campaign_balances WHERE campaign_id = NEW.campaign_id) - NEW.amount > 1000000
      THEN RAISE(ABORT, 'campaign_credit_limit')
  END;
END;

CREATE TRIGGER IF NOT EXISTS wallet_ledger_apply
AFTER INSERT ON wallet_ledger
WHEN NEW.applied = 1
BEGIN
  UPDATE wallet_accounts
    SET balance = balance + NEW.amount, updated_at = NEW.created_at
    WHERE login = NEW.login;
  UPDATE campaign_balances
    SET credits = credits - NEW.amount, updated_at = NEW.created_at
    WHERE NEW.kind = 'allocation'
      AND campaign_id = NEW.campaign_id
      AND owner = NEW.login;
  UPDATE wallet_ledger
    SET balance_after = (SELECT balance FROM wallet_accounts WHERE login = NEW.login)
    WHERE id = NEW.id;
  DELETE FROM wallet_ledger
    WHERE login = NEW.login
      AND id IN (
        SELECT id FROM wallet_ledger
        WHERE login = NEW.login
        ORDER BY created_at DESC, rowid DESC
        LIMIT -1 OFFSET 500
      );
END;

CREATE TRIGGER IF NOT EXISTS track_event_apply
AFTER INSERT ON track_events
BEGIN
  UPDATE campaign_balances
    SET credits = credits - 1, updated_at = NEW.created_at
    WHERE campaign_id = NEW.campaign_id
      AND status = 'active'
      AND credits > 0;
  INSERT OR IGNORE INTO wallet_ledger (
    id, login, kind, amount, balance_after, created_at,
    source_type, site_id, site_name, campaign_id, campaign_title,
    event_key, applied
  )
  SELECT
    NEW.ledger_id, NEW.site_owner, 'earned', NEW.reward, NULL, NEW.created_at,
    NEW.event_type, NEW.site_id, NEW.site_name, NULL, NULL,
    NEW.event_key, 1
  WHERE NEW.reward > 0;
END;
