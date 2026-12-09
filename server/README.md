# Web Service Backend — Mobile Currency Exchange System

## 📌 Overview
Authoritative Web Service for the Mobile Currency Exchange System built with **Node.js 24 and SQLite**.

The service provides:
1. **Authoritative ACID Database**: Relational store for Users, Multi-Currency Wallets, Transaction Ledgers, and Idempotency Keys.
2. **Authentication & Authorisation (`AuthMiddleware` + `AuthController`)**:
   - `POST /api/auth/register`: User registration with `scrypt` password hashing + 5-currency wallet initialization.
   - `POST /api/auth/login`: HS256 JWT session token issuance (24-hour validity).
   - `GET /api/auth/me`: Verified caller identity lookup.
   - Strict `authorizeOwner` anti-IDOR guard (`403 Forbidden` on cross-user access attempts) and caller-scoped idempotency keys.
3. **Complete Read Paths & NBP External Integration**:
   - `GET /health`: Health check and status.
   - `GET /api/rates/latest`: Live National Bank of Poland (NBP Tables A & C) exchange rates with SQLite cache fallback and explicit `503` external failure handling.
   - `GET /api/rates/history`: Historical NBP Table A time series (`?currency=EUR&days=15`) persisted in `rates_history_cache`.
   - `GET /api/wallet/balances`: Authoritative multi-currency portfolio breakdown (Authenticated, caller-scoped).
   - `GET /api/transactions/history`: Chronological transaction audit ledger (Authenticated, caller-scoped).
4. **Complete Write Paths**:
   - `POST /api/wallet/fund`: Simulated PLN funding with atomic wallet increment and `X-Idempotency-Key` duplicate protection.
   - `POST /api/trade/buy` & `POST /api/trade/sell`: Multi-currency atomic conversion with overdraft prevention.
5. **Service Boundary Input Validation & Error Reporting**: Rejects invalid payloads (`400`), missing/tampered/expired JWT (`401`), cross-user access/key probing (`403`), duplicate registration or key payload mismatch (`409`), and missing idempotency keys (`428`).

---

## 🚀 Quickstart & Reproducible Startup Instructions

### Prerequisites
* **Node.js** v22.0.0 or higher (v24 recommended).
* **Zero external dependencies required** (utilizes native `node:sqlite`, `node:crypto`, `node:http`).

### Running the Tests
To verify all 24 automated integration tests (read paths, write paths, idempotency replays, and validation):
```bash
node test_foundation.js
```

### Starting the Server
```bash
# Optional: copy example environment file
cp .env.example .env

# Start server
node src/app.js
```
The server will automatically create and seed the SQLite database at `data/exchange.db` and listen on:
```
http://127.0.0.1:3000
```

---

## 🗄️ Database Architecture
* Engine: Native SQLite (`node:sqlite`) with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.
* Schema: Relational 3NF defined in `src/db/schema.sql`.
* Zero Overdraft Protection: Enforced via `CHECK (balance >= 0)`.
* Seeded Test User: `student@vizja.pl` (Password: `Password123!`, 1,000.00 PLN simulated balance).

---

## 📁 Directory Structure
```
server/
├── .env.example
├── package.json
├── test_foundation.js      # Automated 24-test integration test suite
├── src/
│   ├── app.js              # Server entry point & assembly
│   ├── config.js           # Configuration & environment variables
│   ├── router.js           # HTTP request routing & CORS handler
│   ├── controllers/        # Auth, Rate, Wallet, Trade controllers
│   ├── db/
│   │   ├── database.js     # SQLite connection & transaction helpers
│   │   ├── schema.sql      # Database schema
│   │   └── seed.js         # Initial rates & demo user seed script
│   ├── middleware/         # Auth, Idempotency, and Validation middleware
│   ├── services/           # Rate, Wallet, and Trade business logic
│   └── utils/              # Scrypt hashing, JWT tokens, UUID generators
```
