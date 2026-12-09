# Lab 08 & Milestone M2 | External NBP Data, Mobile Transactions & Working Prototype

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Network-Issues-in-Mobile`  
**Milestone:** **M2 — Working Client/Server Prototype (After Week 08)**

---

## 📚 1. Theoretical Analysis: Mobile Transactions and Their Properties (Slides 13–14)

### 1.1. ACID Properties in Mobile Operations
Mobile distributed operations must uphold core transactional guarantees despite operating across unreliable wireless channels:
* **Atomicity (All-or-Nothing):** A currency purchase consists of multiple dependent mutations (debit PLN wallet, credit EUR wallet, insert ledger row, record idempotency key). Either *every* step commits together, or *none* takes effect. A debit without a matching credit violates atomicity.
* **Consistency (Domain Integrity):** Domain invariants (`balance >= 0`, accurate rate math) must hold before and after every transaction. Spending more PLN than held in the wallet violates consistency.
* **Isolation ("Insulation" in Slide 13):** Concurrent transactions from the same user (e.g., double-tap on "Buy" or overlapping requests from two sessions) must execute as if serialized (`BEGIN IMMEDIATE` in SQLite). Two concurrent purchases reading the same initial `500 PLN` balance must never both spend `400 PLN` into a `-300 PLN` overdraft.
* **Coordinating Server Role:** The mobile client only *initiates* an intent. The backend service and authoritative relational database decide, enforce, and record the final outcome. A loading spinner or client screen state never proves a transaction committed.

---

### 1.2. Mobility, Long-Lived Work, and Ambiguity
Slide 14 highlights three defining challenges of mobile transactions:
1. **Longevity:** Devices may lose signal for minutes or hours while work is pending.
2. **Vulnerability to Errors:** Wireless packets drop, cellular handovers interrupt TCP streams, and batteries die mid-flight.
3. **Heterogeneity:** Diverse mobile clients, OS sleep states, and fluctuating 3G/4G/Wi-Fi networks interact with the same backend.

Because of these conditions, **a client timeout does not prove non-execution**—the server may have committed the transaction and lost only the HTTP response on the wireless downlink. Blindly retrying without a stable operation identity risks double-charging the user.

---

### 1.3. Worked Discussion: Interrupting a Currency Buy Operation

Consider a user buying `100 EUR` for `432.80 PLN`:
* **Database Operations:**
  1. `UPDATE wallets SET balance = balance - 432.80 WHERE user_id = 1 AND currency = 'PLN'`
  2. `UPDATE wallets SET balance = balance + 100.00 WHERE user_id = 1 AND currency = 'EUR'`
  3. `INSERT INTO transactions (...) VALUES (...)`
  4. `INSERT INTO idempotency_keys (key, ..., response_body) VALUES ('K-101', ...)`

| Interruption Point | What the Server / DB Knows | What the Mobile Client Knows | Safe Follow-Up Action |
| :--- | :--- | :--- | :--- |
| **1. Before Server Receipt** | Nothing (`K-101` unseen; balances unchanged). | Timeout / socket drop (`UNCONFIRMED`). | Re-send `POST /api/trade/buy` with **identical `X-Idempotency-Key: K-101`**. Server executes once and commits. |
| **2. During Server Processing** | SQLite `BEGIN IMMEDIATE` rolls back automatically on crash/error; nothing committed (`K-101` absent). | Timeout / `500` error (`UNCONFIRMED`). | Re-send with `K-101`. Because rollback left DB clean, server executes cleanly once. |
| **3. After Commit, Before ACK** | Trade committed (`-432.80 PLN`, `+100 EUR`); receipt saved under `K-101`. | Timeout after 5s — **cannot distinguish** Case 1 from Case 3! | Re-send with **identical `K-101`** (or query `/api/transactions/history`). Server finds `K-101`, skips deduction, and replays the stored `200 OK` receipt. |

---

### 1.4. Check Understanding Answers

1. **Which component must enforce wallet consistency?**  
   *Answer:* **The coordinating backend Web Service and authoritative Relational Database** (via `BEGIN IMMEDIATE` transactions and `CHECK (balance >= 0)` constraints), never the mobile client alone.
2. **Why does timeout not prove non-execution?**  
   *Answer:* An HTTP timeout only proves that the client did not receive a reply within its deadline (e.g., 5.0 s). The request may have arrived at the server, committed to the database, and only the *response packet* was dropped on the return wireless path.
3. **How does stable request identity help after a lost reply?**  
   *Answer:* Assigning a unique `X-Idempotency-Key` (UUIDv4) to the operation allows the client to safely retry upon reconnection. If the server already committed that key, it returns the stored authoritative outcome instead of executing a second debit/credit.

---

## 🌐 2. Lab 08 Implementation: NBP External API & Milestone M2 Prototype

### 2.1. National Bank of Poland (NBP) API Integration
Implemented in [`server/src/services/rateService.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/services/rateService.js) and [`server/src/controllers/rateController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/rateController.js):
1. **Current Exchange Rates (`GET /api/rates/latest`):**
   * Queries NBP **Table A** (`https://api.nbp.pl/api/exchangerates/tables/A/?format=json`) for official middle rates (`mid`) and **Table C** (`.../tables/C/?format=json`) for official buy/sell bid & ask rates (`bid`, `ask`) with a 4.0-second timeout (`AbortController`).
   * Combines data for `EUR`, `USD`, `GBP`, and `CHF`, storing `effectiveDate`, `source = 'NBP_LIVE_API'`, and `last_retrieved_at` in SQLite `rates_cache`.
2. **Historical Exchange Rates (`GET /api/rates/history?currency=EUR&days=15`):**
   * Queries NBP Table A historical endpoint (`https://api.nbp.pl/api/exchangerates/rates/A/{code}/last/{days}/?format=json`) for up to 90 days.
   * Persists points into SQLite `rates_history_cache` and returns chronological `{ date, rate }` points for the client sparkline chart.
3. **External-Data Boundary, Failure Surfacing & Test Substitute:**
   * If `api.nbp.pl` is unreachable, times out, returns HTTP 5xx, or outage simulation (`?simulateFailure=1`) is toggled:
     * Under `?strictExternal=1` (or when no cache exists), the service returns **`503 Service Unavailable`** with `externalSourceStatus: 'NBP_UNAVAILABLE'` so the client renders a red **`⛔ External NBP API Failure (HTTP 503)`** alert.
     * In default cache-fallback mode, the service serves cached/seeded substitute rates from SQLite with **`isCachedFallback: true`**, `externalSourceStatus: 'NBP_UNAVAILABLE_CACHED_FALLBACK'`, and `externalError`, prompting an amber warning banner in the client UI.
   * Seeded test substitute data in [`server/src/db/seed.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/db/seed.js) is explicitly labeled `NBP_TABLE_A_C_SIMULATED` / `NBP_TABLE_A_SIMULATED`.

### 2.2. Mobile Client Historical Chart & Failure Display
Implemented in [`client/public/index.html`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/public/index.html) and [`client/public/app.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/public/app.js):
* **Historical NBP Trend Card:** Currency selector (`EUR`, `USD`, `GBP`, `CHF`), timeframe (`7D`, `15D`, `30D`), SVG sparkline chart, and `Min / Latest / Max` indicators.
* **NBP Outage Toggle (`🌐 NBP: OK / Down`):** Lets reviewers toggle an upstream NBP API outage live and observe the client's explicit external-data failure banner (`503`) and historical trend error state.

---

## 📦 3. Milestone M2 Evidence Summary (Working Client/Server Prototype)

### 3.1. Implemented Function List (M2 Scope)
| Function | Status | Endpoint / Client Component |
| :--- | :---: | :--- |
| **F1:** User Registration & 5-Wallet Initialization | ✅ Working | `POST /api/auth/register` + Auth Modal |
| **F2:** Login, HS256 JWT & Caller Identification | ✅ Working | `POST /api/auth/login`, `GET /api/auth/me` + Session Bar |
| **F3:** Simulated PLN Account Funding | ✅ Working | `POST /api/wallet/fund` + Top-Up Modal |
| **F4:** Live NBP Current Rates (Tables A & C) + Fallback | ✅ Working | `GET /api/rates/latest` + `Rates` Tab |
| **F5:** Historical NBP Rates Trend (7D / 15D / 30D) | ✅ Working | `GET /api/rates/history` + SVG Sparkline Chart |
| **F6:** Currency Buy Operation (ACID + Idempotent) | ✅ Working | `POST /api/trade/buy` + `Trade` Tab |
| **F7:** Currency Sell Operation (ACID + Idempotent) | ✅ Working | `POST /api/trade/sell` + `Trade` Tab |
| **F8:** Authenticated Multi-Currency Wallet Balances | ✅ Working | `GET /api/wallet/balances` + `Wallet` Tab |
| **F9:** Authenticated User-Scoped Transaction Ledger | ✅ Working | `GET /api/transactions/history` + `History` Tab |
| **External-Data Failure & Auth Rejection Guards** | ✅ Working | `503` NBP Alert Banner, `401`/`403` Service Enforcement |

### 3.2. Reproducible Startup & Verification Instructions
```powershell
# 1. Start the integrated Web Service + Mobile Web Client + SQLite DB
cd server
node src/app.js
# Open http://127.0.0.1:3000/ in browser (Demo user: student@vizja.pl / Password123!)

# 2. Run all automated verification suites (from repository root):
node tests/test_lab08_nbp_m2.js          # 26 assertions (NBP live + history + 503 failure + M2 E2E)
node tests/test_lab07_auth.js            # 29 assertions (Auth, isolation, 401/403 anti-IDOR)
node server/test_foundation.js           # 24 assertions (DB foundation, ACID, idempotency)
node client/test_client_communication.js # 22 assertions (Client HTTP & error classification)
```

### 3.3. Known Gaps & Planned M3 Enhancements (Weeks 09–13)
1. **Automated Read Retries with Exponential Backoff (Lab 10):** Client currently uses a single `fetch` with a manual "Retry" banner rather than automatic 1s/2s/4s backoff retries on `GET` endpoints.
2. **Client-Side 5.0s Hard Request Timeout in Browser UI (Lab 10):** `MobileApiClient` (`client/src/services/apiClient.js`) already implements a 5.0s `AbortController` timeout, which will be wired into `client/public/app.js` alongside explicit in-flight timeout/lost-response recovery flows.
3. **15-Minute TTL Freshness Enforcement & Pending Intent Outcome Discovery (Labs 11–12):** While `localStorage` caches snapshots offline, automatic TTL expiry coloring (green/yellow/red badges) and automatic reconnection synchronization of unconfirmed pending `X-Idempotency-Key` intents will be completed in M3.
4. **Formal Network-Failure Evidence Table (Lab 13):** Proxy-level packet/response drops and full failure-evidence tables will be recorded in M3.
