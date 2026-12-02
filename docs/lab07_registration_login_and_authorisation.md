# Lab 07 | Registration, Login & Authorisation and DATA ON AIR Broadcast Selection

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Network-Issues-in-Mobile`  
**Milestone:** Towards M2 (Working Client/Server Prototype)

---

## 📚 1. Theoretical Analysis: DATA ON AIR & Broadcast Selection (Slides 11–12)

### 1.1. Shared Data Transmission vs. Individual Requests
Under **DATA ON AIR** (broadcast delivery), a server or base station pushes commonly needed information across a shared wireless broadcast channel instead of replying separately to every mobile client's unicast request:

* **Scalability Advantage:** Whether 10 or 10,000 clients listen within the coverage area, the wireless broadcast bandwidth cost remains constant ($O(1)$ server transmissions instead of $O(N)$ unicast round trips).
* **Limited-Power Listening (Indexing & Sleep Mode):** When broadcasts follow a predictable **broadcast schedule** (or include an index directory indicating when each category will air), a mobile client can keep its radio in **low-power sleep mode**, wake up strictly for the slot containing its desired item, receive it, and return to sleep.
* **Efficiency Trade-off:** Power and traffic savings depend on the **hit ratio** (how much of the broadcast stream is actually relevant to listeners) and **access latency** (average wait time of $\frac{T_{\text{cycle}}}{2}$ for the next broadcast slot).

---

### 1.2. Selecting What Goes On Air (Slide 12 Analysis)
Slide 12 defines four criteria for selecting and ordering broadcast content:

1. **Place-Linked Content (Spatial Relevance):** Broadcast data relevant to users physically near the transmitter (e.g., local city district parking availability, transit delays), avoiding waste for distant users.
2. **Statistical Demand & Dynamic Inclusion:** Prioritize items requested most frequently in historical logs while dynamically adding/removing items as demand shifts.
3. **Priority Scheduling:** High-urgency or high-utility items receive higher broadcast frequency (more slots per cycle) than low-priority background items.
4. **Advertising / Paid Announcements:** Commercial messages compete for scarce airtime; therefore, essential operational data must remain structurally separated and prioritized ahead of paid content so safety or core utility is never starved.

---

### 1.3. Freshness, Broadcast Cadence & Transaction Authority
* **Cadence vs. Freshness:** Rapidly changing data (e.g., live exchange rate ticks or available parking spots) becomes stale quickly. If the broadcast refresh cadence is slower than the data's rate of change, clients act on obsolete information.
* **Broadcast vs. Authoritative Transactions (Project A):** Currency exchange rates (`GET /api/rates/latest` read-only data) are identical for all users and could be distributed via shared broadcast. However, **an actual buy/sell trade (`POST /api/trade/buy`) cannot use broadcast**—it requires an individual, authenticated, server-validated transaction with duplicate protection (`X-Idempotency-Key`) and database ACID commit. Broadcast distribution never establishes transaction authority.

---

### 1.4. Worked Discussion: Designing a District Broadcast Cycle

Consider a 60-second repeating broadcast cycle for a central city district with three information categories:

| Order / Priority | Category | Update Cadence / Slots | How It Becomes Stale |
| :---: | :--- | :--- | :--- |
| **1 (Highest)** | **Public Currency Rates / Emergency Advisories** | Every **15 s** (4 slots/cycle) | Rapid market updates or sudden road closures invalidate older snapshots within seconds/minutes. |
| **2 (Medium)** | **District Parking Availability Summary** | Every **30 s** (2 slots/cycle) | Cars entering/leaving garages alter free-space counts continuously. |
| **3 (Lowest)** | **Local Paid Announcements / Merchant Promos** | Every **60 s** (1 slot/cycle) | Static promotional offers remain valid for hours/days; lowest urgency. |

```
[Cycle = 60s]: [Rates/Alerts (0s)] -> [Parking (10s)] -> [Rates/Alerts (15s)] -> [Rates/Alerts (30s)] -> [Parking (40s)] -> [Rates/Alerts (45s)] -> [Paid Promo (55s)]
```

* **Comparison with Individual Requests:** With 500 mobile users querying rates and parking every minute, unicast requires $500 \times 2 = 1,000$ uplink requests + $1,000$ downlink replies ($2,000$ wireless exchanges/min). Broadcast requires **0 uplink requests** and **1 shared cyclic transmission**, saving massive uplink contention.
* **When Can the Phone Safely Reduce Listening Power?** Immediately after reading the **broadcast index/schedule header**, the phone knows the exact future millisecond offset of its desired category (e.g., slot at `t = 30s`). It can safely enter **low-power radio sleep mode** during all other slots (such as paid promos or unrelated categories) and wake up right before its slot.

---

### 1.5. Check Understanding Answers

1. **Which data benefits most from shared transmission?**  
   *Answer:* Read-only, location-relevant or globally identical data needed concurrently by many users in the same area (e.g., public NBP exchange rates, weather alerts, district parking summaries).
2. **Why do cadence and freshness interact?**  
   *Answer:* Freshness measures how closely a received value reflects current reality. If broadcast cadence (how often an item is refreshed and re-aired) is longer than the volatility window of the underlying data, listeners receive outdated values before the next cycle arrives.
3. **How could paid content conflict with a service priority?**  
   *Answer:* Because broadcast airtime is strictly finite. Giving excessive cycle slots or higher priority to paid advertisements increases the cycle length ($T_{\text{cycle}}$), delaying urgent/high-demand operational data and forcing mobile radios to stay awake longer (draining battery).

---

## 🔐 2. Lab 07 Implementation: Registration, Login & Authorisation

### 2.1. Caller Identification & Password Security
* **Password Storage:** [`server/src/utils/crypto.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/utils/crypto.js) hashes passwords using Node's native `crypto.scryptSync` with a random 16-byte per-user salt and compares hashes via `crypto.timingSafeEqual`.
* **Session Tokens (HS256 JWT):** Upon successful `POST /api/auth/login`, [`authController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/authController.js) signs a JSON Web Token (`alg: HS256`, 24h expiry) containing `{ id, email, fullName }`.
* **Caller Identification on Protected Routes:** [`createAuthMiddleware(db)`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/middleware/auth.js) verifies the `Authorization: Bearer <token>` signature and expiration, then confirms the user record still exists in the `users` table and attaches `req.user` directly from the database row.

---

### 2.2. Per-User Record Ownership & Service-Side Enforcement
All protected endpoints derive the target account strictly from the verified JWT (`req.user.id`), **never trusting client-supplied identity fields**, and reject unauthorized requests independently of UI controls:

| Resource / Endpoint | Auth Required | Ownership & Access Rule | Unauthorized / Tampered Response |
| :--- | :---: | :--- | :--- |
| `GET /api/rates/latest` | No | Public read-only NBP proxy data. | N/A |
| `GET /api/auth/me` | Yes | Returns only `req.user`'s profile row. | `401 Unauthorized` (missing/bad/expired JWT) |
| `GET /api/wallet/balances` | Yes | Queries `wallets WHERE user_id = req.user.id`. Rejects `?userId=other`. | `401 Unauthorized` / `403 Forbidden` |
| `GET /api/users/:id/wallets` | Yes | `authorizeOwner` verifies `:id === req.user.id`. | `401 Unauthorized` / `403 Forbidden` |
| `POST /api/wallet/fund` | Yes | Credits only `req.user.id`'s PLN wallet; rejects `{ userId: other }` and cross-user idempotency keys. | `401` / `403` / `428` / `400` |
| `POST /api/trade/buy` & `/sell` | Yes | Executes atomic swap strictly on `req.user.id`'s wallets; idempotency keys scoped to owner. | `401` / `403` / `428` / `400` |
| `GET /api/transactions/history` | Yes | Queries `transactions WHERE user_id = req.user.id`. | `401 Unauthorized` / `403 Forbidden` |

*(Note: Project A has no administrative role; every user strictly owns and operates only on their own account, wallets, idempotency keys, and transaction history.)*

---

### 2.3. Mobile Client Auth Flow & Signed-In View During Connection Loss
Implemented in [`client/public/index.html`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/public/index.html) and [`client/public/app.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/public/app.js):

1. **Registration & Login Modal:** Users can switch between **Sign In** and **Register** (`POST /api/auth/register` initializes all 5 wallets at `0.00` and logs the user in), or sign out via the header **Sign Out** button.
2. **Unauthenticated Gates:** While signed out, the `Trade`, `Wallet`, and `History` tabs display an authentication gate prompting login/registration. Even if a user bypasses the UI via `curl`/scripts, the backend service enforces `401` and `403`.
3. **Signed-In View During Connection Loss (Without Inventing Operations):**
   * Session metadata (`token`, `user`) and the last confirmed read-only snapshots (`cachedRates`, `cachedBalances`, `cachedTransactions`) are persisted in `localStorage`.
   * When the device goes **Offline** (`🔴 Offline` or dropped link) while signed in:
     * The user **remains in their signed-in view**, able to inspect their cached rates, cached wallet balances, and cached transaction history, all clearly marked with `⚠️ Offline — Cached snapshot from [time]`.
     * All data-changing buttons (`Confirm Buy/Sell`, `+ Top Up PLN`) are **blocked offline**, displaying an explicit warning: *"Offline — Signed-In Read-Only Mode: Trading is blocked offline. No transaction is invented without server confirmation."*
     * The app **never** creates a fake transaction receipt or optimistically modifies local wallet balances without an authoritative HTTP `200 OK` from the server.

---

## 🧪 3. Valid & Rejected Access Paths Verification (`tests/test_lab07_auth.js`)

Running `node tests/test_lab07_auth.js` verified **29/29** test assertions (0 failures):
* **Valid Paths:** Registration (`201`), Login (`200`), `GET /api/auth/me`, isolated Alice vs. Bob wallets & transaction histories (`Alice = 2,000 PLN -> 50 EUR`, `Bob = 0.00 PLN & 0 transactions`).
* **Rejected Paths:** Unauthenticated requests to all 6 protected endpoints (`401`), tampered JWT signature (`401`), expired JWT (`401`), ghost user JWT (`401`), cross-user `?userId=Alice` (`403`), `/api/users/Alice/wallets` (`403`), `{ userId: Alice }` in POST body (`403`), and cross-user `X-Idempotency-Key` replay (`403`).

---

## 📝 4. Design & Model Differences Recorded Since M1
1. **Added `GET /api/auth/me` Endpoint:** Added to [`docs/api_contract.md`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/docs/api_contract.md) so the mobile client can validate persisted JWT sessions on startup without re-prompting for credentials.
2. **Implemented `GET /api/transactions/history` & `TransactionController`:** Moved from planned M1 design into working backend & frontend code (`History` tab), strictly scoped by `req.user.id`.
3. **Added `authorizeOwner` Anti-IDOR Guard & Caller-Scoped Idempotency:** Enhanced `AuthMiddleware` and `IdempotencyMiddleware` to reject cross-user parameter spoofing and cross-user idempotency key probing with `403 Forbidden`.
4. **Password Hashing Mechanism:** Replaced BCrypt with Node.js native `crypto.scryptSync` + 16-byte random salt to retain zero external package dependencies while maintaining industry-standard memory-hard password hashing.
5. **All-Currency Wallet Initialization on Registration:** `POST /api/auth/register` now initializes all 5 supported wallets (`PLN`, `EUR`, `USD`, `GBP`, `CHF`) at `0.00` so newly registered users immediately see the complete portfolio structure.
