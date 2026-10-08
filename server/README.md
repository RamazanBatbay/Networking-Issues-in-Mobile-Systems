# Web Service (Backend) — Mobile Currency Exchange System

## Overview
Authoritative Web Service for the Mobile Currency Exchange System built with **Node.js, Express, and TypeScript**.

## Key Responsibilities
1. **Authentication & Authorization**: User registration, login, JWT token issuance & verification.
2. **NBP API Proxy**: Integrates with National Bank of Poland API (`http://api.nbp.pl/`), handles caching of exchange rates.
3. **Wallet & Trading Logic**: Virtual PLN funding, balance checks, atomic currency buy/sell transactions.
4. **Idempotency Engine**: Server-side deduplication using `X-Idempotency-Key` headers to ensure single execution of data-changing requests.

## Directory Structure (Planned)
```
server/
├── src/
│   ├── config/          # Environment variables & constants
│   ├── controllers/     # Auth, Rate, Wallet, Trade controllers
│   ├── middleware/      # Auth guard, Idempotency middleware, Error handler
│   ├── models/          # Relational DB models (User, Wallet, Transaction, IdempotencyKey)
│   ├── services/        # NBP integration, Trade execution logic
│   └── app.ts           # Express application entry point
├── package.json
└── tsconfig.json
```
