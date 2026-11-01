# Lab 02 | Requirements, Network Scenarios & INFORM Strategy Analysis

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Networking-Issues-in-Mobile-Systems`  
**Milestone:** Towards M1 (Analysis & Design Checkpoint)

---

## 📚 1. Theoretical Analysis: The INFORM Strategy & Location/State Reporting

### 1.1. The INFORM Contract
Under the **INFORM strategy**, the mobile user (client) proactively communicates their status (such as geographic location or device state) to the authoritative service.
- **Contract Principle:** Delivery and routing begin from the *last reported position/state*. Communication energy and wireless bandwidth are expended on updates *before* a message or transaction is needed.
- **Core Truth:** The stored position/state is an **observation from a specific point in time**, not definitive proof that the user is still at that coordinate or in that state when the service subsequently attempts delivery.
- **Analogy to Currency Exchange:** When the client fetches an exchange rate from the server (which proxy-caches from NBP), the stored client rate is a snapshot from that moment ($T_{fetch}$). As time passes without a refresh, the system's certainty regarding the rate's validity degrades until it is declared stale.

---

### 1.2. Comparison of Reporting Rules

| Reporting Rule | Operational Trigger | Advantages | Disadvantages / Inefficiencies |
| :--- | :--- | :--- | :--- |
| **Temporal Rule** | Triggered strictly at periodic time intervals ($\Delta t$). | Highly predictable traffic pattern; trivial client implementation. | **Wastes traffic for stationary users**; introduces massive position error for high-speed users between intervals. |
| **Distance Rule** | Triggered when physical travel exceeds distance threshold ($\Delta d$). | Follows user displacement closely; does not waste bandwidth when stationary. | Continuous sensor measurement (GPS/accelerometer) expends battery; bursty network traffic during highway travel. |
| **Coordinate-Change Rule** | Triggered when user enters a new cell, zone, or discrete coordinate boundary. | Directly aligns with cellular network routing areas / location areas (LA/RA). | Ping-pong effect (thrashing) when a user lingers on the border between two cells/zones. |
| **Mixed Rule** | Evaluates a hybrid condition: $(\Delta d > D_{thresh}) \lor (\Delta t > T_{max})$ with a deadband $(\Delta t > T_{min})$. | Balances freshness and overhead: bounds staleness while eliminating stationary waste and border thrashing. | Increased algorithmic complexity on client device. |

---

### 1.3. Freshness, Cost, and Uncertainty Trade-Off

$$\text{Total Cost} = \text{Reporting Cost (Signaling Overhead)} + \text{Uncertainty Cost (Search / Paging / Miss Penalty)}$$

- **High-frequency reporting:** Eliminates uncertainty, but saturates the wireless channel, depletes mobile battery, and congests backend ingress.
- **Low-frequency reporting:** Conserves battery and radio resources, but dramatically expands the uncertainty search radius, leading to delayed delivery or stale state assumptions.
- **Observation Metadata Requirement:** Every state or position report **must** carry its observation timestamp ($T_{obs}$), and the receiver must enforce an explicit staleness rule (e.g., if $T_{now} - T_{obs} > TTL$, state is marked *unverified*).

---

### 1.4. Worked Discussion: Stationary Person vs. Moving Vehicle

Consider two mobile entities under a **Time Rule ($\Delta t = 60\text{ s}$)** vs. a **Distance Rule ($\Delta d = 500\text{ m}$)**:

1. **Stationary User (at a desk):**
   - *Time Rule:* Sends 60 reports per hour, transmitting identical coordinates. **100% of these messages are redundant waste.**
   - *Distance Rule:* Sends 0 reports per hour. Resource consumption is optimal.
2. **Vehicle Crossing Multiple Coverage Areas ($100\text{ km/h} \approx 27.8\text{ m/s}$):**
   - *Time Rule:* At 60 s intervals, the vehicle traverses $\approx 1.67\text{ km}$ between updates. If an urgent message arrives at $t = 59\text{ s}$, the system attempts delivery to a cell where the vehicle was over 1.6 km ago, causing paging failure or handoff drops.
   - *Distance Rule:* Sends an update every 500 m ($\approx \text{every } 18\text{ s}$). The system tracks the vehicle accurately, guaranteeing successful cell handoff and delivery.

---

### 1.5. Check Understanding Answers

1. **Which reporting rule wastes messages for a stationary user?**  
   *Answer:* The **Temporal (Time-based) rule**. It blindly dispatches periodic reports regardless of whether the mobile node has changed position or state.
2. **What does the system know immediately after an INFORM update?**  
   *Answer:* The system knows the user's position/state **at the exact instant the report was generated ($T_{obs}$)**. It does *not* know future trajectory or whether the user remained there milliseconds later.
3. **How can a mixed rule limit both stale information and traffic?**  
   *Answer:* A mixed rule applies dual bounds: an upper time limit ($T_{max}$) prevents data from becoming infinitely stale for slow-moving users, while a spatial/deadband filter ($D_{min}$, $T_{min}$) prevents redundant transmissions when the user is stationary or oscillating across boundaries.

---

## 🎯 2. Complete Functional Requirements (Project A)

Every requirement is formulated with verifiable acceptance criteria.

| ID | Function Name | Requirement Description & Scope | Verification / Acceptance Criteria | Priority |
| :--- | :--- | :--- | :--- | :--- |
| **F1** | User Registration | Client submits email, password, and name. Service hashes password (BCrypt) and creates account. | System returns HTTP 201 with user profile; rejects duplicate email with HTTP 409. | High |
| **F2** | User Authentication | User logs in with email and password. Service issues signed JWT token with 24h validity. | Valid credentials return HTTP 200 + JWT; invalid credentials return HTTP 401; logout invalidates client token. | High |
| **F3** | Simulated Account Funding | Authenticated user deposits virtual PLN into their account (simulated wallet top-up). | Balance increments in DB; funding transaction is appended to ledger; UI immediately reflects updated balance. | High |
| **F4** | Fetch Live NBP Rates | Service queries NBP API (Tables A and C) for foreign exchange rates (EUR, USD, GBP, CHF) against PLN. | Service serves rates within 500ms (from server cache) or queries NBP; client shows buy/sell rates with retrieval timestamp. | High |
| **F5** | Fetch Historical Trends | Service queries NBP API for historical rate series (7 days / 30 days) for charting. | Client displays interactive rate trend chart; fallback to locally cached historical points if offline. | Medium |
| **F6** | Currency Buy Operation | User converts PLN into a target foreign currency (e.g., EUR) at the authoritative current exchange rate. | Atomically deducts PLN, credits foreign currency in DB transaction, logs transaction record, and returns 200 OK. | High |
| **F7** | Currency Sell Operation | User converts foreign currency back into PLN base currency at authoritative rate. | Atomically deducts foreign currency, credits PLN, validates sufficient balance, logs transaction record. | High |
| **F8** | Wallet Balances Display | Client renders multi-currency balance breakdown (PLN, EUR, USD, GBP, CHF) with total portfolio value in PLN. | Accurately computes $\sum (\text{Balance}_i \times \text{Rate}_i)$; updates within 1s of trade execution. | High |
| **F9** | Transaction Audit Ledger | Read-only chronological history of all deposits, purchases, and sales with rates, timestamps, and status. | Sorted newest-first; includes unique transaction ID, type, source/target currencies, and idempotency key reference. | High |
| **F10** | Offline Rate Inspection | When network is unreachable, client renders the most recently cached NBP rates from local storage. | Rates render instantly offline; UI prominently displays `"Offline - Cached at [Date/Time]"` banner. | High |

---

## ⚡ 3. Non-Functional & Mobile Network Requirements

| ID | Requirement Name | Description & Mechanism | Target Metric / Acceptance Threshold |
| :--- | :--- | :--- | :--- |
| **N1** | Normal Response Time | Latency for read/write endpoints under healthy 4G/5G/Wi-Fi. | $t \le 2.0\text{ s}$ for 95% of requests ($p95$). |
| **N2** | Hard Request Timeout | Mobile client HTTP client cutoff timer for non-responsive requests. | Strictly **$5.0\text{ s}$**. Client aborts socket and triggers failure handler. |
| **N3** | Read Retry Policy | Automated retry strategy for idempotent read requests (`GET /rates`, `GET /wallet`). | Maximum **3 retries** with exponential backoff: $1\text{ s} \to 2\text{ s} \to 4\text{ s}$. |
| **N4** | Write Duplicate Protection | Protection against duplicate currency trades and fundings caused by dropped acks. | **$100\%$ deduplication**. Every write transmits a unique `X-Idempotency-Key` (UUIDv4). Server executes once. |
| **N5** | Cache Freshness & TTL | Local storage caching of exchange rates on mobile device. | **TTL = 15 minutes**. Displays green `"Live"` cue if age $\le 15\text{m}$, yellow `"Cached"` cue if $> 15\text{m}$ or offline. |
| **N6** | Connection State Detection | Client real-time awareness of network interface state. | Detects disconnection and updates UI banner within $\le 1.0\text{ s}$ via `@react-native-community/netinfo`. |
| **N7** | Reconnection Sync | Automatic synchronization of account wallet balances and ledger upon connection restoration. | Triggered automatically within $\le 3.0\text{ s}$ of network interface regaining Internet access. |
| **N8** | Transactional Atomicity | Server database updates must be strictly ACID compliant. | Multi-currency wallet operations run in an isolated DB transaction (`BEGIN ... COMMIT`). Zero partial deductions. |

---

## 🔒 4. Safe Reads vs. Authoritative Writes & Offline Policy

### 4.1. Separation of Concerns

```
[ Request Type ]
       │
       ├── READ OPERATIONS (GET /rates, GET /wallet, GET /transactions)
       │     ├── Idempotent & Safe by definition (RFC 7231).
       │     ├── Safe to retry automatically on network timeout/loss.
       │     └── Permitted to serve from Local Cache when offline (with freshness cue).
       │
       └── DATA-CHANGING WRITE OPERATIONS (POST /trade/buy, POST /trade/sell, POST /wallet/fund)
             ├── Non-idempotent by default; alters authoritative financial balance.
             ├── MUST NOT be silently retried without an identical `X-Idempotency-Key`.
             └── Requires authoritative database validation and atomic commit.
```

### 4.2. Offline Write Handling Decision: Blocked vs. Queued

> **Architectural Decision: Data-changing write actions are BLOCKED while offline.**

#### 💡 Justification:
In a currency exchange application, rates fluctuate continuously according to market dynamics (NBP publications). 
1. **Arbitrage & Slippage Risk:** If the client queued buy/sell trades offline and silently executed them upon reconnection hours later, the exchange rate would have drifted, resulting in unexpected losses or unfair currency arbitrage.
2. **Financial Authorization Rule:** In accordance with the project brief (*"never claim success without server confirmation"*), the app disables the "Confirm Buy/Sell" and "Fund Account" buttons when offline.
3. **User-Visible Cue:** If the user attempts to submit a trade while offline, the UI displays a clear modal:
   > ⛔ *"Offline: Currency transactions require an active, authoritative connection to the exchange service. Please reconnect to execute this trade."*

---

## 🧪 5. Comprehensive Network-Scenario Matrix

This matrix specifies the expected behaviors under all required network conditions, providing measurable criteria for test verification.

| Scenario ID | Network Scenario | Failure Trigger & Simulation | User-Visible Client State | Client Internal State | Web Service & DB State | Pass / Fail Test Assertion |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SC-01** | **No connection before Read request** | Device in Airplane Mode; user opens Rates tab. | Displays last cached rates; amber banner: `"Offline - Showing rates cached at 12:30:00"`. | `NetInfo.isConnected = false`. Supresses HTTP call; loads rates from SQLite cache. | No incoming request received. | **PASS** if cached rates are visible, freshness time is displayed, and no crash/infinite spinner occurs. |
| **SC-02** | **No connection before Write request** | Device offline; user views trade screen and clicks "Buy EUR". | Buy button is disabled or tapping opens dialog: `"Cannot execute trade while offline."` | Network guard intercepts submit; generates no network packet; aborts. | No database transaction initiated. | **PASS** if zero HTTP requests are sent and balance remains unchanged on both client and server. |
| **SC-03** | **Loss AFTER submitting Write (Server committed, response lost)** | Client sends `POST /trade/buy` with `Idempotency-Key: K1`. Network severed immediately after server receives packet. | UI displays: `"Network interrupted. Verifying transaction status..."` with retry action. | HTTP socket times out at 5.0s. Client retains pending intent `{key: K1, type: BUY}`. | Server executes DB transaction (deducts PLN, adds EUR), commits, and saves response body linked to `K1`. | **PASS** if on reconnection, client retries with `K1`, server returns 200 OK without double-deduction, and balances match. |
| **SC-04** | **Loss AFTER submitting Write (Server never received request)** | Client sends `POST /trade/buy` with `Idempotency-Key: K2`. Uplink dropped before server receives packet. | UI displays: `"Connection lost before transaction reached server. Retrying..."` | HTTP client times out at 5.0s. Retains intent `{key: K2}`. | Server has no record of `K2`. No DB changes made. | **PASS** if retrying with `K2` processes the trade exactly once, returning 200 OK with correct new balances. |
| **SC-05** | **Request Timeout (Slow/Hung Server)** | Proxy introduces 10.0s delay to `GET /wallet`. | Loading spinner for 5.0s, followed by error toast: `"Request timed out. Please check your connection."` | Client timer triggers at 5000ms; aborts Axios/Fetch call (`ECONNABORTED`). | Server may complete query late, but client has closed socket. | **PASS** if client cancels request at exactly 5.0s ($\pm 200\text{ms}$) and displays actionable retry prompt. |
| **SC-06** | **Delayed Response within Timeout** | Network latency is 3.5s (high cellular latency, but $< 5.0\text{s}$). | Loading spinner visible for 3.5s; then smoothly updates UI with fresh data. | HTTP request completes successfully within timeout threshold. | Server logs standard 200 OK response with 3.5s round-trip. | **PASS** if response is parsed correctly without timeout trigger or UI error. |
| **SC-07** | **Read Retry with Exponential Backoff** | Client sends `GET /rates`. Packet dropped twice; 3rd attempt succeeds. | Loading state persists briefly (~3.5s); then rates display normally with no error banner. | Attempt 1 fails $\to$ wait 1s $\to$ Attempt 2 fails $\to$ wait 2s $\to$ Attempt 3 succeeds. | Server receives and services the 3rd HTTP request. | **PASS** if network logs confirm exactly 3 attempts with 1s and 2s delays, and UI displays fresh rates. |
| **SC-08** | **Duplicate Write Request (Idempotency Key Check)** | Client or test script submits `POST /trade/buy` with identical `Idempotency-Key: K3` twice. | Both requests return successful trade confirmation receipt. | Second request sends identical `X-Idempotency-Key: K3`. | Server recognizes `K3` in DB; skips balance deduction; returns cached response of 1st run. | **PASS** if wallet balance was deducted exactly ONCE, even though two 200 OK responses were received. |
| **SC-09** | **Competing / Concurrent Data-Changing Requests** | User double-taps "Buy 100 EUR" within 50ms with insufficient funds for two trades. | First tap completes successfully; second tap returns: `"Insufficient funds"` or deduplicated response. | UI debounces button on 1st tap; if both fire, each carries distinct keys or identical key. | DB transaction isolation (`SERIALIZABLE` / `IMMEDIATE`) prevents negative balance race condition. | **PASS** if user wallet balance never drops below zero and no race condition occurs. |
| **SC-10** | **Cached Display & Freshness Cue Validation** | Client caches rates at 12:00. Device stays connected. At 12:20 (age 20 min > 15 min TTL), user views screen. | Shows rates with yellow badge: `"Rates cached 20 min ago. Pull down to refresh."` | Background fetch triggered or freshness status evaluated as `STALE`. | Server serves fresh rates on user pull-to-refresh. | **PASS** if freshness cue reflects $> 15\text{m}$ age and pull-to-refresh fetches new rates from server. |
| **SC-11** | **Restored Connectivity Synchronization** | Device transitions from Offline $\to$ Online after 10 minutes. | Green toast appears: `"Back online. Balances and rates updated."` Offline banner disappears. | NetInfo triggers `online` event; triggers `syncWallet()` and `syncRates()`. | Web service receives sync queries and returns current authoritative balances and rates. | **PASS** if UI refreshes data automatically within 3.0s of network restoration without manual reload. |

---

## 🛠️ 6. Plan for Milestone Verification in Code
In the upcoming implementation labs (M2 and M3), these 11 scenarios will be validated using:
1. **Network Simulation Middleware**: An Express middleware in `server/` capable of simulating artificial delay, dropped responses, and HTTP 504 errors via query flags (e.g., `?simulate_loss=response_drop`).
2. **Automated Test Harness**: A test suite in `tests/network_scenarios.test.ts` that systematically executes each matrix scenario and asserts on client/server consistency.
