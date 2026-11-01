# Lab 01 | Project Setup & Architecture Deliverables

**Course:** Networking Issues in Mobile Systems  
**Project Choice:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Networking-Issues-in-Mobile-Systems`  

---

## 🎯 1. Topic Decision & Repository Setup

- **Chosen Topic:** Project A — Mobile Currency Exchange System
- **Core Technologies Selected:**
  - **Mobile Client:** React Native / Expo (TypeScript) with local storage & NetInfo state monitoring.
  - **Web Service:** Node.js + Express (TypeScript) with JWT security and Idempotency key tracking.
  - **Database:** SQLite / PostgreSQL (Relational DB with foreign key constraints and ACID transactions).
  - **External API:** National Bank of Poland (NBP) API (`http://api.nbp.pl/`).

---

## 📐 2. End-to-End System Architecture & Data Flow

```
+-----------------------------------------------------------------------------------+
|                                 MOBILE CLIENT TIER                                |
|  +------------------+   +----------------------+   +--------------------------+   |
|  |  React Native    |   |  Local Storage Cache |   |  Network Status Observer |   |
|  |  UI Components   |   |  (SQLite / Async)    |   |  (@react-native/netinfo) |   |
|  +--------+---------+   +----------+-----------+   +------------+-------------+   |
+-----------|------------------------|----------------------------|-----------------+
            |                        |                            |
            +------------------------+----------------------------+
                                     |
                                     |  WIRELESS NETWORK SEGMENT
                                     |  (Cellular / Wi-Fi)
                                     |  [Latency, Packet Loss, Drops, Timeout = 5s]
                                     v
+-----------------------------------------------------------------------------------+
|                                  WEB SERVICE TIER                                 |
|  +--------------------+   +---------------------+   +--------------------------+  |
|  | REST API Gateway   |   | Idempotency Engine  |   | Rate Proxy & Server Cache|  |
|  | (Auth, JWT, DTOs)  |   | (Header X-Idempot-Key)| | (NBP API Fetcher)        |  |
|  +---------+----------+   +----------+----------+   +------------+-------------+  |
+------------|-------------------------|---------------------------|----------------+
             |                         |                           |
             +-------------------------+                           |
                                       |                           v
                                       v             +--------------------------+
                        +--------------------------+ | NBP External Rate API    |
                        | Authoritative DB         | | (http://api.nbp.pl/)     |
                        | (Users, Wallets, Tx, Keys| +--------------------------+
                        +--------------------------+
```

---

## 📊 3. Data Owners & Boundary Matrix

| Entity | Data Owner / Primary Source | Mobile Client Role | Synchronization & Freshness Rule |
| :--- | :--- | :--- | :--- |
| **Exchange Rates** | National Bank of Poland (NBP) API | Read-Only Local Cache | Web service proxies NBP rates every hour. Mobile caches rates locally with 15-minute TTL and displays timestamp. |
| **User Accounts** | Web Service DB (`USERS`) | Auth Token Holder | Authenticated via JWT; user identity validated on every protected API call. |
| **Wallet Balances** | Web Service DB (`WALLETS`) | Read-Only Display | Authoritative balance resides in DB. Mobile receives balance updates as part of trade confirmations. |
| **Transaction History**| Web Service DB (`TRANSACTIONS`) | Read-Only Ledger | Historical records fetched on view; appended upon server trade confirmation. |
| **Pending Intents** | Mobile Client (`Local Storage`) | Intent Owner | Intent generated with UUIDv4 key; retried until server confirms commit. |

---

## 🔄 4. User Journeys

### 🟢 Normal User Journeys

#### Journey N1: Account Creation, Login & Simulated Funding
1. User registers an account via mobile app (`POST /api/auth/register`).
2. Server creates user record and initializes PLN wallet balance at `0.00 PLN`.
3. User logs in (`POST /api/auth/login`) and receives a signed JWT session token.
4. User taps "Fund Account" and inputs `1,000 PLN`.
5. Mobile app sends `POST /api/wallet/fund` with authorization token.
6. Web service credits PLN balance atomically, logs funding transaction, and returns updated balance `1,000 PLN`.

#### Journey N2: Live Rate Browsing & Currency Purchase (PLN -> EUR)
1. User opens "Rates" view. Client requests `GET /api/rates/latest`.
2. Web service returns NBP exchange rate (e.g., `1 EUR = 4.35 PLN`) and timestamp `2026-10-08 14:00:00`.
3. User selects EUR, enters amount `100 EUR`, and presses "Buy EUR".
4. Client generates `X-Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000` and posts request to `POST /api/trade/buy`.
5. Web service validates PLN balance (requires 435 PLN), deducts 435 PLN, adds 100 EUR, writes transaction log, and saves idempotency key record.
6. Server responds with `200 OK`. App updates local balance display and shows trade receipt.

---

### 🔴 Interrupted User Journeys (Network Drops)

#### Journey I1: Offline Rate Browsing (Loss of Connectivity Before Request)
1. Device drops wireless connection while user is navigating the app.
2. User taps "Exchange Rates". Client network observer (`NetInfo`) detects `isOnline: false`.
3. Client suppresses HTTP request and queries local SQLite/AsyncStorage cache.
4. UI displays cached rates alongside an explicit visual banner:  
   > ⚠️ **Offline Mode** — Showing rates cached on 2026-10-08 at 13:45:00.
5. Currency purchase actions display a warning: *"Network connection required to commit trade."*

#### Journey I2: Currency Exchange During Drop / Lost Server Ack ("Uncertain Outcome")
1. User submits trade: "Buy 100 EUR for 435 PLN".
2. Mobile client attaches `X-Idempotency-Key: a1b2c3d4-e5f6-7890-abcd-ef1234567890` and dispatches `POST /api/trade/buy`.
3. Web service receives request, opens DB transaction, deducts 435 PLN, adds 100 EUR, logs transaction, and commits DB.
4. **Network connection drops before the HTTP response reaches the mobile app**.
5. Client HTTP client times out after 5.0 seconds (`ETIMEDOUT`). UI indicates: *"Response interrupted. Re-connecting to confirm..."*
6. Upon network restoration, client automatically retries the identical request carrying `X-Idempotency-Key: a1b2c3d4-e5f6-7890-abcd-ef1234567890`.
7. Web service Idempotency Engine intercepts request, identifies that `a1b2c3d4...` was already processed, skips trade execution, and re-sends the stored `200 OK` transaction confirmation.
8. Client displays success screen without duplicate deduction.

---

## ⚠️ 5. Initial Network Risk Analysis & Failure Scenarios

| Failure Scenario | Network Root Cause | System Risk | Design Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **No Connection before Request** | Airplane mode, loss of cell coverage | User cannot view rates or perform operations | Serve cached rates with clear timestamp cue; block trade actions or queue explicit intent |
| **Loss of Connection after POST Submission** | Cell handover, drop during ACK transmission | User retries, risking duplicate trade execution | Mandate `X-Idempotency-Key` (UUIDv4) header; server deduplicates write operations |
| **High Latency / Slow Response** | Congested cellular network | App freezes indefinitely | Enforce strict 5.0s client timeout; show active loading status and cancel option |
| **Stale Exchange Rates** | NBP API unavailable or client offline for extended period | User trades on outdated financial rates | Enforce 15-min cache TTL; server re-verifies live rate prior to authoritative commit |
