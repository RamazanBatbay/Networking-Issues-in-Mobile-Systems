# Lab 09 | Transactions, Consistency & Disconnection Reconnection Choices

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Network-Issues-in-Mobile`  
**Milestone:** Towards M3 (Network-Resilient Application)

---

## 📚 1. Theoretical Analysis: Disconnections & Reconnection Choices (Slide 15)

### 1.1. Causes of Long-Term Mobile Disconnection
Slide 15 identifies two primary causes of long-term disconnection in mobile environments:
1. **Leaving System Coverage Range:** Moving outside cellular base-station or Wi-Fi coverage (tunnels, basements, rural dead zones).
2. **Power-Saving Terminal Shutdown:** Switching off the mobile terminal or placing its wireless radio into deep sleep to conserve battery.

Because these outages last far longer than a short HTTP timeout (e.g., 5.0 s), a simple retry loop cannot bridge them. The mobile application must enforce explicit policies for cached data, permitted offline actions, and reconciliation upon reconnection.

---

### 1.2. Design Handles: Version Stamp, Callback, and Break
Slide 15 names three architectural handles for managing disconnected replicas and stale assumptions:

| Design Handle | Conceptual Role | Implementation in Project A (Currency Exchange) |
| :--- | :--- | :--- |
| **Version Stamp** | Identifies the revision of a local copy so divergence/staleness can be detected. | Every wallet row carries a monotonically increasing integer `version` (`v1, v2, ...`). Trade requests may send `expectedVersion` from the cached client wallet; any mismatch returns `409 STALE_WALLET_VERSION`. |
| **Callback** | Notifies the other side of an authoritative state change when communication is available. | Upon reconnection (`online`), the client synchronizes balances and history (`GET /api/wallet/balances`, `GET /api/transactions/history`) and receives updated `version` stamps and `lastSyncedAt` timestamps. |
| **Break** | Aborts or invalidates an operation whose preconditions/assumptions can no longer be maintained. | If a user is offline, data-changing trades are **blocked** (broken locally before submission). If a client reconnects with an outdated `expectedVersion` after another session altered the wallet, the server **breaks** the request with `409 Conflict` rather than committing on stale assumptions. |

---

### 1.3. Worked Discussion: Disconnected Balance/Rates -> Reconnection Divergence

1. **Before Disconnection ($T_0$):** Phone fetches `1 EUR = 4.3280 PLN` and wallet `{ PLN: 1000.00 (v2), EUR: 0.00 (v1) }`.
2. **While Offline ($T_1$):**
   * **Visible Status of Data:** Rates & balances remain readable, explicitly labeled **`⚠️ Offline — Cached snapshot from [T0] (v2)`** (last known values, NOT proof of current server state).
   * **Purchase Attempt:** User taps "Buy 100 EUR". The app **blocks** the write (`Offline — Signed-In Read-Only Mode: Trading is blocked offline. No transaction is invented without server confirmation`).
3. **Reconnection ($T_2$) — Discovering Changed Server Balance:**
   * Suppose another session funded `+200 PLN` or spent `700 PLN` while the phone was offline, advancing the server wallet to `PLN: 300.00 (v3)`.
   * **Decision:**
     * **Refresh:** Immediately pull authoritative `GET /api/wallet/balances`, `GET /api/rates/latest`, and `GET /api/transactions/history`.
     * **Break:** Any pending draft/intent relying on the stale `v2` balance (`expectedVersion: 2`) is broken (`409 STALE_WALLET_VERSION`) so the user sees the new `300.00 PLN (v3)` balance before deciding whether to submit a smaller purchase.
     * **Confirm:** Only operations explicitly confirmed by an authoritative server `200 OK` receipt (or resolved via `X-Idempotency-Key` replay) are marked confirmed.

---

### 1.4. Check Understanding Answers

1. **Which two disconnection causes does the slide give?**  
   *Answer:* (1) **Leaving the system's wireless coverage range**, and (2) **switching off the mobile terminal to save power**.
2. **Why mark cached balances with freshness information?**  
   *Answer:* Because a cached balance is a snapshot from an earlier observation time ($T_0$) and may have diverged due to concurrent sessions, pending settlements, or expired assumptions. Freshness cues (`lastSyncedAt`, `version`) prevent users from mistaking stale local data for authoritative server state.
3. **When is breaking an operation safer than continuing it?**  
   *Answer:* Whenever the preconditions that justified the user's intent no longer hold—for example, when exchange rates shifted significantly, when `expectedVersion` reveals the wallet balance changed concurrently, or when the device is offline without an authoritative link. Breaking avoids executing an unintended or overdraft transaction.

---

## ⚖️ 2. Lab 09 Implementation: Transactions & Consistency

### 2.1. Coherent Multi-Step Buy & Sell Execution
Implemented in [`server/src/services/tradeService.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/services/tradeService.js) and [`server/src/db/database.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/db/database.js):

* **Single Atomic Transaction (`BEGIN IMMEDIATE ... COMMIT / ROLLBACK`):**
  Every `BUY` or `SELL` executes inside SQLite's write-locked `IMMEDIATE` transaction boundary (`PRAGMA busy_timeout = 5000`), ensuring:
  1. Authoritative balance & `version` read inside the lock (eliminating TOCTOU race conditions).
  2. Conditional atomic debit (`UPDATE wallets SET balance = ROUND(balance - ?, 4), version = version + 1 WHERE user_id = ? AND currency_code = ? AND balance >= ?`).
  3. Atomic credit & `version` increment on the target wallet.
  4. Insertion into `idempotency_keys` and `transactions` within the **same commit**.
* **Zero-Overdraft & Consistency Invariants:**
  * Database `CHECK (balance >= 0)` constraint guarantees negative balances are physically impossible.
  * Insufficient funds return `400 Bad Request` before any wallet mutation commits.
  * Mid-transaction faults trigger `ROLLBACK;`, guaranteeing all-or-nothing atomicity (never a debit without a matching credit).

---

### 2.2. Version-Stamp Optimistic Check & Client Integration
* **Database Schema ([`server/src/db/schema.sql`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/db/schema.sql)):** Added `version INTEGER NOT NULL DEFAULT 1` to `wallets`.
* **API & Client ([`server/src/controllers/tradeController.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/server/src/controllers/tradeController.js), [`client/public/app.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/public/app.js)):**
  * `GET /api/wallet/balances` returns each wallet's `version` (`v1`, `v2`, ...) alongside `lastSyncedAt`, rendered directly in the Wallet tab.
  * `POST /api/trade/buy` and `POST /api/trade/sell` accept optional `expectedVersion`. If the server wallet advanced while the client was offline or viewing a stale copy, the server breaks the trade with **`409 Conflict` (`STALE_WALLET_VERSION`)**, and the mobile client refreshes balances immediately.

---

## 🧪 3. Verification Evidence: Success, Rejection & Competing Requests (`tests/test_lab09_consistency.js`)

Running `node tests/test_lab09_consistency.js` executed **16 assertions (16 Passed, 0 Failed)** proving consistency across normal, invalid, faulted, and concurrent cases:

| Test Case | Setup & Trigger | Observed Result & DB State Proof |
| :--- | :--- | :--- |
| **Normal Coherent Buy & Sell** | User has `1,000.00 PLN`; buys `100 EUR` (`439.90 PLN`), then sells `40 EUR`. | Both return `200 OK`; `PLN` and `EUR` balances, `version` stamps, and `transactions` rows match 100%. |
| **Invalid Balance Rejection** | Attempt `BUY 5,000 EUR` and `SELL 999 EUR`. | Both return `400 Insufficient balance`; SQLite `wallets`, `version`, and `transactions` count remain unchanged. |
| **Mid-Transaction Rollback** | Injected `SIMULATED_CRASH_AFTER_PLN_DEBIT` between debit and credit. | `ROLLBACK` restores `PLN` balance to pre-trade value; `0` partial `USD` credit or ledger entries committed. |
| **Competing `BUY` Race (5 parallel requests)** | `1,000.00 PLN` balance (enough for **1** `150 EUR` buy at `659.85 PLN`). Fired **5 simultaneous `POST /api/trade/buy`** via `Promise.all` with 5 unique keys. | **1** returned `200 OK`; **4** rejected with `400 Insufficient PLN`. DB holds `340.15 PLN`, `150.00 EUR`, and **`COUNT(BUY) = 1`**. |
| **Competing `SELL` Race (4 parallel requests)** | `150.00 EUR` balance; fired **4 simultaneous `POST /api/trade/sell`** (`100 EUR` each). | **1** returned `200 OK`; **3** rejected with `400 Insufficient EUR`. DB holds exact `50.00 EUR`. |
| **Stale Version-Stamp Break** | Client sends `expectedVersion: v2` after another session funded wallet to `v3`. | Server breaks operation with **`409 STALE_WALLET_VERSION`**; zero mutation occurs. |
