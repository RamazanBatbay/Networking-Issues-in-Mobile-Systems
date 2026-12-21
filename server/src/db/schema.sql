-- ============================================================================
-- Database Schema for Mobile Currency Exchange System
-- Relational 3NF with Foreign Keys, Check Constraints & ACID Support
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. USERS Table
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- Index for rapid email lookups during login
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- 2. WALLETS Table (Virtual multi-currency balances per user with version stamp)
CREATE TABLE IF NOT EXISTS wallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    currency_code TEXT NOT NULL,
    balance REAL NOT NULL DEFAULT 0.0000,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT DEFAULT (datetime('now')),
    CONSTRAINT chk_positive_balance CHECK (balance >= 0),
    CONSTRAINT uq_user_currency UNIQUE (user_id, currency_code)
);

CREATE INDEX IF NOT EXISTS idx_wallets_user_currency ON wallets(user_id, currency_code);

-- 3. IDEMPOTENCY_KEYS Table (Duplicate Request Deduplication Engine)
CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_path TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    response_body TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idempotency_user ON idempotency_keys(user_id);

-- 4. TRANSACTIONS Table (Authoritative Financial Audit Ledger)
CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('FUND', 'BUY', 'SELL')),
    source_currency TEXT NOT NULL,
    source_amount REAL NOT NULL CHECK (source_amount > 0),
    target_currency TEXT NOT NULL,
    target_amount REAL NOT NULL CHECK (target_amount > 0),
    exchange_rate REAL NOT NULL,
    idempotency_key TEXT UNIQUE,
    executed_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (idempotency_key) REFERENCES idempotency_keys(key)
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_executed ON transactions(user_id, executed_at DESC);

-- 5. RATES_CACHE Table (Server-side NBP / Simulated Rates with Freshness Cue)
CREATE TABLE IF NOT EXISTS rates_cache (
    currency_code TEXT PRIMARY KEY,
    currency_name TEXT NOT NULL,
    buy_rate REAL NOT NULL,
    sell_rate REAL NOT NULL,
    mid_rate REAL NOT NULL,
    effective_date TEXT,
    source TEXT NOT NULL DEFAULT 'NBP_TABLE_A_C',
    last_retrieved_at TEXT DEFAULT (datetime('now'))
);

-- 6. RATES_HISTORY_CACHE Table (Historical NBP Time Series)
CREATE TABLE IF NOT EXISTS rates_history_cache (
    currency_code TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    mid_rate REAL NOT NULL,
    source TEXT NOT NULL DEFAULT 'NBP_TABLE_A',
    retrieved_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (currency_code, effective_date)
);

CREATE INDEX IF NOT EXISTS idx_rates_history_curr_date ON rates_history_cache(currency_code, effective_date DESC);

