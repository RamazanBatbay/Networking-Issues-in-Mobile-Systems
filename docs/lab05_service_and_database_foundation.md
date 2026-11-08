# Lab 05 | Web Service & Database Foundation and Uncertain Position Query Cost

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Network-Issues-in-Mobile`  
**Milestone:** Towards M2 (Working Client/Server Prototype)  

---

## 📚 1. Theoretical Analysis: Uncertain Position and Query Cost

### 1.1. Three Facets of Mobile Query Cost
When a mobile distributed system executes a query, the total resource expenditure breaks down into three distinct components:

$$\text{Total Query Cost} = C_{\text{user\_search}} + C_{\text{execution}} + C_{\text{communication}}$$

1. **User Search Cost ($C_{\text{user\_search}}$):**  
   The overhead required to locate the mobile node or establish its current spatial/temporal coordinates. Under pure SEARCH, this involves radio paging across candidate cells. Under INFORM, it is virtually zero at query initiation because the system reads the last cached state.
2. **Execution Time Cost ($C_{\text{execution}}$):**  
   The computational cycles, CPU time, and database I/O needed to process candidate data (spatial index queries, filtering, rate conversions, sorting).
3. **Communication Cost ($C_{\text{communication}}$):**  
   The signaling messages, payload bytes, radio power consumption, and bandwidth consumed across the wireless uplink/downlink. Wireless communication is typically orders of magnitude more expensive in latency and battery than local server computation.

---

### 1.2. The Circle of Possible Positions (Slide 8 Analysis)

```
                       Uncertainty Radius R = v_max * Δt
                             ╭─────────────────╮
                             │        •        │
                 [Facility 1]│     (x0, y0)    │       [Facility 2]
                             │   Last Known    │
                             │    Position     │
                             ╰─────────────────╯
```

When a mobile client reported coordinates $(x_0, y_0)$ at timestamp $T_{\text{obs}}$, its position after elapsed time $\Delta t = T_{\text{now}} - T_{\text{obs}}$ is not a discrete point, but an **uncertainty region** bounded by radius:
$$R(\Delta t) = v_{\max} \cdot \Delta t$$

#### ⚠️ The Point-Estimate Fallacy:
* If the system evaluates a query assuming the user is still exactly at $(x_0, y_0)$, it produces a **point-estimate answer**.
* However, if the user moved to the western edge of the circle, **Facility 1** is nearest; if they moved to the eastern edge, **Facility 2** is nearest.
* Therefore, a single point estimate cannot represent all possible query origins. An answer that is mathematically correct for $(x_0, y_0)$ may be fundamentally incorrect and misleading for the actual user.

#### Service Mitigation Options:
1. **Candidate Set Return:** Return all facilities that *could* be nearest from any point inside the uncertainty circle.
2. **On-Demand Location Refresh:** Solicit a fresh GPS/cellular fix from the device before answering.
3. **Explicit Metadata Cues:** Return the best estimate while explicitly stating the observation timestamp and uncertainty radius ($T_{\text{obs}}, R$).

---

### 1.3. Worked Discussion: Facility Distance & Time Elapsed

Consider an uncertainty circle centered at $(x_0, y_0)$ with radius $R$, and two facilities $F_1$ and $F_2$:

1. **Can one facility be definitely closer from every point in the circle?**  
   *Condition:* $F_1$ is strictly closer than $F_2$ from every point inside the circle **if and only if**:
   $$\text{dist}((x_0, y_0), F_1) + R < \text{dist}((x_0, y_0), F_2) - R$$
   $$\iff \text{dist}((x_0, y_0), F_2) - \text{dist}((x_0, y_0), F_1) > 2R$$
   If the separation between the facilities is smaller than the diameter of the circle ($2R$), the ranking is **ambiguous**—the true nearest facility depends on where inside the circle the user actually is.

2. **Enlarging the circle ($\Delta t_2 > \Delta t_1$):**  
   As time passes without an update, $R$ expands. As $R$ grows, the probability of ambiguity increases until virtually any surrounding facility could be nearest.

3. **Trade-off: Immediate Old Position vs. Requesting Fresh Fix:**
   * **Immediately using old position:**
     * *Response Time:* **Ultra-fast (< 50ms)**; processing begins immediately without waiting for radio communication.
     * *Communication Cost:* **Zero uplink signaling**.
     * *Risk:* Potential for high error / wrong facility recommendation.
   * **Requesting fresh position fix:**
     * *Response Time:* **High latency (1.0s – 4.0s)**; involves radio wake-up, GPS acquisition, cellular uplink, and network round-trip.
     * *Communication Cost:* Consumes battery and wireless channel signaling.
     * *Accuracy:* **100% reliable and current**.

---

### 1.4. Check Understanding Answers

1. **Why can one estimated point produce a misleading answer?**  
   *Answer:* Because the mobile entity has moved during the elapsed time $\Delta t$. Evaluating a spatial or state query from an obsolete point assumes zero mobility; from the user's actual current location, distances, rankings, and relevance may be completely inverted.
2. **Which cost does an old INFORM report initially save?**  
   *Answer:* It saves **User Search Cost ($C_{\text{user\_search}}$)** and **Communication Cost ($C_{\text{communication}}$)**. Work can commence immediately on the server using stored data without waiting for an active wireless polling/paging round.
3. **How would you communicate uncertainty to the user?**  
   *Answer:* Present the calculated result accompanied by explicit freshness and precision cues. For example:
   * A visual timestamp: *"Rates as of 14:15:00 (12 minutes ago)"*.
   * An accuracy/staleness badge: Green (*Live / Fresh*), Yellow (*Cached / Uncertain*), Red (*Stale / Offline*).
   * A prominent pull-to-refresh action allowing the user to request authoritative re-synchronization.

---

## 🛠️ 2. Lab 05 Implementation: Service & Database Foundation

In accordance with Lab 05 requirements, the web service and relational database foundation have been implemented in the repository under [`server/`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/).

### 2.1. Technology & Architectural Choices
* **Runtime:** Node.js 24 (`v24.12.0`).
* **Database Engine:** Node.js 24 Native SQLite (`node:sqlite`), running in WAL mode with enforced foreign keys (`PRAGMA foreign_keys = ON;`).
* **Security & Crypto:** Node.js native `node:crypto` implementing Scrypt password hashing, timing-safe equality checks, and HMAC SHA-256 JWT tokens.
* **Portability:** Zero external npm build dependencies, ensuring instant, reproducible startup on any platform without internet/sandbox friction.

---

### 2.2. Database Schema (3NF with ACID Integrity)
The schema [`server/src/db/schema.sql`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/db/schema.sql) defines:
1. `users`: Stores user identity, login credentials, and scrypt password hashes.
2. `wallets`: Stores balances per currency with `CONSTRAINT chk_positive_balance CHECK (balance >= 0)`.
3. `idempotency_keys`: Stores client UUID tokens, request hashes, and cached authoritative responses.
4. `transactions`: Authoritative ledger linking executed trades and funding to idempotency keys with foreign key integrity.
5. `rates_cache`: Stores official / simulated exchange rates with observation timestamps.

---

### 2.3. Implemented Service Operations

#### 1. Complete Read Path: `GET /api/rates/latest`
* **Controller:** [`rateController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/rateController.js)
* **Service:** [`rateService.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/services/rateService.js)
* **Response:** Returns Table A & C exchange rates (EUR, USD, GBP, CHF against PLN) with `Cache-Control: public, max-age=900` (15-minute client freshness cue) and authoritative server retrieval timestamp.

#### 2. Complete Read Path: `GET /api/wallet/balances`
* **Controller:** [`walletController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/walletController.js)
* **Service:** [`walletService.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/services/walletService.js)
* **Authentication:** Mandates valid JWT Bearer token via `auth.js`.
* **Response:** Computes multi-currency balances and total portfolio value in base currency (PLN).

#### 3. Complete Write Path: `POST /api/wallet/fund`
* **Controller:** [`walletController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/walletController.js)
* **Service:** [`walletService.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/services/walletService.js)
* **Protection:** Requires `X-Idempotency-Key` (UUIDv4).
* **Transaction:** Atomically credits PLN balance in `wallets`, writes ledger entry in `transactions`, and commits response in `idempotency_keys`.

#### 4. Complete Write Path: `POST /api/trade/buy` & `POST /api/trade/sell`
* **Controller:** [`tradeController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/tradeController.js)
* **Service:** [`tradeService.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/services/tradeService.js)
* **Protection:** Atomic multi-wallet balance adjustment. Rejects overdrafts before database commit.

---

### 2.4. Service Boundary Input Validation & Interpretable Errors
* **Missing Idempotency Key:** Returns `428 Precondition Required` (`"Data-changing operations mandate an X-Idempotency-Key header."`).
* **Negative Funding / Trade:** Returns `400 Bad Request` (`"Funding amount must be a positive number greater than 0."`).
* **Invalid Currency:** Returns `400 Bad Request` (`"Target currency must be one of: EUR, USD, GBP, CHF."`).
* **Duplicate Submission (Idempotent):** Returns `200 OK` with header `X-Idempotency-Replay: true` and identical transaction receipt without modifying balances twice.
* **Payload Mismatch on Same Key:** Returns `409 Conflict` (`"Idempotency Key was previously executed with a different request payload."`).

---

## 🧪 3. Verification & Test Execution Evidence

The test suite [`server/test_foundation.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/test_foundation.js) executes automated end-to-end integration tests:

```
========================================================
🧪 Starting Lab 05 Foundation Integration Tests...
========================================================

[Group 1: Service Health]
  ✅ PASS: Health endpoint responds with 200 OK
  ✅ PASS: Status is HEALTHY

[Group 2: Complete Read Path — Exchange Rates]
  ✅ PASS: Rates endpoint returns 200 OK
  ✅ PASS: Includes 15-minute Cache-Control header
  ✅ PASS: Returns supported currencies (EUR, USD, GBP, CHF)
  ✅ PASS: Rates contain positive numerical exchange values
    Sample rate: 1 CHF = 4.626 PLN

[Group 3: Authentication & Identity]
  ✅ PASS: User registration returns 201 Created
  ✅ PASS: New user assigned auto-increment primary key ID
  ✅ PASS: Login returns 200 OK
  ✅ PASS: Received signed JWT token

[Group 4: Service Boundary Validation]
  ✅ PASS: Data-changing request without X-Idempotency-Key rejected with 428 Precondition Required
  ✅ PASS: Negative funding rejected with 400 Bad Request
  ✅ PASS: Returns actionable validation message

[Group 5: Complete Write Path — Simulated Funding]
  ✅ PASS: Funding request returns 200 OK
  ✅ PASS: PLN balance authoritatively updated to 1,500.00 PLN
  ✅ PASS: Response explicitly flags funding as simulated

[Group 6: Idempotency Protection]
  ✅ PASS: Retried request returns 200 OK
  ✅ PASS: Header indicates cached authoritative replay
  ✅ PASS: Replays identical transaction receipt ID
  ✅ PASS: Authoritative balance remains 1,500.00 PLN (Zero duplicate credit!)

[Group 7: Complete Trade Write Path — Buy Currency]
  ✅ PASS: Buy trade execution returns 200 OK
  ✅ PASS: Credited exactly 100 EUR
  ✅ PASS: Deducted appropriate PLN equivalent
  ✅ PASS: New EUR balance is 100.00
    Trade details: Paid 439.9 PLN for 100 EUR at rate 4.399
    Updated Balances: PLN: 1060.1, EUR: 100

========================================================
🏁 Test Summary: 24 Passed, 0 Failed
========================================================
```

---

## 🚀 4. Reproducible Startup Instructions

### Prerequisites
* Node.js v22.0.0 or higher (built-in SQLite support).

### Startup Steps
1. Navigate to the server directory:
   ```bash
   cd server
   ```
2. (Optional) Configure environment variables:
   ```bash
   cp .env.example .env
   ```
3. Run the automated verification test suite:
   ```bash
   node test_foundation.js
   ```
4. Start the live backend server:
   ```bash
   node src/app.js
   ```
   Server listens on `http://127.0.0.1:3000`.

---

## 📝 5. Design Changes & Adaptations Since M1
1. **Zero-Dependency Native Architecture:**  
   Rather than requiring external npm packages for SQLite (`better-sqlite3` or `sqlite3`) which require native C++ compiler toolchains (`node-gyp`), we utilized Node.js 24's built-in `node:sqlite` (`DatabaseSync`) and `node:crypto`. This guarantees 100% platform portability across Windows, Linux, and macOS without compilation issues.
2. **Foreign Key Insertion Sequencing:**  
   In `schema.sql`, `transactions.idempotency_key` references `idempotency_keys.key`. To strictly satisfy SQLite's active foreign key enforcement (`PRAGMA foreign_keys = ON;`), the service inserts the initial `idempotency_keys` record first inside the transaction, writes to `transactions`, and then commits the final JSON response body.

