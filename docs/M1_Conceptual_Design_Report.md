# Mobile Currency Exchange System (Project A)

**University:** University of Economics and Human Sciences in Warsaw  
**Course:** Network Issues in Mobile Systems  
**Document:** Milestone M1 Revision — Conceptual Design Report  
**Supervisor:** Prof. Marcin Kacprowicz  
**Author:** Ramazan Batbay / 54813  
**Git Repository:** <https://github.com/RamazanBatbay/Network-Issues-in-Mobile>

---

## 1. General Information

This project document establishes the formal conceptual design, system modeling, database schema, REST API contract, and network resilience mechanisms for **Project A: Mobile Currency Exchange System** as part of the *Network Issues in Mobile Systems* curriculum.

The core challenge in mobile distributed systems is the intrinsic unreliability of wireless links: cellular handover drops, unpredictable latency jitter, dead zones, and dropped response acknowledgments. This design details an authoritative architecture that guarantees strict financial data consistency and seamless user recovery under adverse conditions.

---

## 2. Project Description

### 2.1. Project Objective

The objective is to architect and deliver an integrated mobile-service-database application that enables users to securely authenticate, fund simulated multi-currency wallets (base currency PLN), inspect official current and historical exchange rates sourced from the **National Bank of Poland (NBP) API**, and execute foreign currency purchase and sale transactions (EUR, USD, GBP, CHF).

The application treats network degradation as a primary operating condition rather than an edge-case failure, implementing explicit detection of connection loss, strict request timeouts (5.0s), exponential backoff retries for safe reads, client-side idempotency generation, and server-side duplicate transaction deduplication.

### 2.2. Project Scope & Tier Boundaries

- **Mobile Client Tier (React Native / Expo + TypeScript):** Cross-platform UI interface, active network status observation (`@react-native-community/netinfo`), local SQLite/storage rate caching with freshness cues, UUIDv4 idempotency key generation, and offline action blocking.
- **Web Service Tier (Node.js + Express + TypeScript):** Authoritative business logic, JWT authentication, NBP API rate proxying with in-memory caching, schema validation, and an Idempotency Middleware that intercepts repeated transactions to guarantee exact-once execution.
- **Authoritative Database Tier (Relational DB / SQLite / PostgreSQL):** Transactional store maintaining `USERS`, `WALLETS`, `TRANSACTIONS`, and `IDEMPOTENCY_KEYS` with ACID isolation (`SERIALIZABLE`), primary/foreign key constraints, and check constraints preventing negative balances.
- **External Data Boundary:** National Bank of Poland (NBP) Web API (`http://api.nbp.pl/`) providing Tables A and C official exchange rates.

---

## 3. System Requirements

### 3.1. Functional Requirements

| ID | Function Name | Description & Acceptance Criteria | Priority |
| :--- | :--- | :--- | :--- |
| **F1** | User Registration | New users create accounts with email, password, and full name. Server hashes password with BCrypt (cost factor 10) and initializes an empty PLN wallet. Duplicate email returns HTTP 409. | High |
| **F2** | User Authentication | Users log in with email and password to receive a signed JWT token valid for 24 hours. Protected endpoints enforce Bearer authentication. | High |
| **F3** | Simulated Account Funding | User tops up simulated virtual PLN balance via `POST /api/wallet/fund`. Funding is strictly virtual and identified as simulated in receipts and transaction logs. | High |
| **F4** | Fetch Live Rates (NBP) | System fetches official rates from NBP API (Tables A & C). Server caches rates for 1 hour; mobile client caches for 15 minutes with explicit timestamp indicators. | High |
| **F5** | Historical Rates & Trends | Users inspect historical rate trends (7-day / 30-day) for EUR, USD, GBP, CHF to evaluate market trajectories. | Medium |
| **F6** | Currency Buy Operation | User converts PLN into target currency at authoritative NBP rate. Deducts PLN, credits foreign currency atomically, and logs a permanent ledger record. | High |
| **F7** | Currency Sell Operation | User converts held foreign currency back to PLN. Validates sufficient balance, deducts foreign currency, and credits PLN atomically. | High |
| **F8** | Wallet Balances Overview | Displays real-time balances for all currencies (PLN, EUR, USD, GBP, CHF) alongside total estimated portfolio value in PLN. | High |
| **F9** | Transaction Audit Ledger | Chronological audit history of all funding, buy, and sell actions with transaction IDs, applied rates, timestamps, and idempotency references. | High |
| **F10** | Offline Rate Inspection | When device network is severed, users can browse the most recently cached NBP rates with a prominent visual freshness/cached cue. | High |

### 3.2. Non-Functional & Mobile Network Requirements

| ID | Requirement | Description | Category | Target Metric |
| :--- | :--- | :--- | :--- | :--- |
| **N1** | Normal Response Time | Rapid response under healthy 4G/5G/Wi-Fi wireless links. | Performance | p95 ≤ 2.0 s |
| **N2** | Client Request Timeout | Strict client socket timeout to prevent indefinite UI freezing. | Network Resiliency | Strictly 5.0 s |
| **N3** | Read Retry Policy | Exponential backoff retry loops for safe read endpoints (`GET`). | Network Resiliency | 3 retries (1s, 2s, 4s) |
| **N4** | Write Duplicate Protection | Deduplication engine using client UUIDv4 `X-Idempotency-Key`. | Data Integrity | 100% Deduplication |
| **N5** | Local Cache & Freshness | Client rate cache TTL with visible observation timestamp. | Offline Usability | TTL = 15 minutes |
| **N6** | Offline Detection Speed | UI transitions to offline state upon disconnection. | Mobile Awareness | ≤ 1.0 s |
| **N7** | Reconnection Sync | Automatic state reconciliation upon network restoration. | Synchronization | ≤ 3.0 s after online |
| **N8** | Security & Authorisation | JWT session validation and BCrypt password encryption. | Security | JWT + BCrypt (cost 10) |

### 3.3. Safe Reads vs. Authoritative Writes & Offline Policy

> **Safe Reads (Idempotent):** Endpoints such as `GET /rates` and `GET /wallet/balances` do not modify server state. When dropped or timed out, the client safely retries them up to 3 times or falls back to local storage cache with a visual timestamp cue.

> **Authoritative Writes & Offline Decision:** Financial operations (`POST /trade/buy`, `POST /trade/sell`, `POST /wallet/fund`) change authoritative balances. In accordance with course guidelines, **data-changing write actions are BLOCKED while offline**. Queuing trades offline introduces extreme exchange rate drift and slippage risks. The client disables submit buttons and displays an explicit offline dialog. The app *never claims success without authoritative server confirmation*.

---

## 4. UML Diagrams

### 4.1. UML Use Case Diagram

The use case model delineates user-facing interactions, backend services, external NBP data proxying, and core architectural rules (authentication, idempotency validation, cache inspection, and atomic database commits).

**UML Use Case Structure:**

```text
[Mobile User] ---> (F1: Register Account) ---------------------> [Authoritative DB]
              ---> (F2: Login & Obtain JWT) ------------------> [Authoritative DB]
              ---> (F3: Simulated Funding) --<<include>> Auth -> [Authoritative DB]
              ---> (F4: Browse Live Rates) --<<include>> Cache -> [NBP Public API]
              ---> (F5: Historical Rates) --------------------> [NBP Public API]
              ---> (F6: Buy Currency) -----<<include>> Auth
                                      -----<<include>> Idempotent Guard
                                      -----<<include>> Atomic DB Tx -> [Authoritative DB]
              ---> (F7: Sell Currency) ----<<include>> Idempotent Guard
              ---> (F8: View Wallets) ------------------------> [Authoritative DB]
              ---> (F9: View Ledger) -------------------------> [Authoritative DB]
              ---> (F10: Offline Cached Inspection) ----------> [Local Storage]
              ---> (Outcome Discovery / Sync) ---------------> [Authoritative DB]
```

### 4.2. Class Diagram (Mobile Client & Web Service)

The class diagram defines the structural organization of the client and service layers across the wireless network boundary:

**Class Model Architecture:**

```text
+-----------------------------------------------------------------------------------+
| MOBILE CLIENT TIER                                                                |
| - MobileApiClient: timeoutMs (5000), maxRetries (3), get(), postWithIdempotency() |
| - NetworkObserver: isConnected, subscribe(), triggerReconnectionSync()            |
| - LocalRateCache: localStore, TTL_MS (900000), saveRates(), getCachedRates()      |
| - WalletStore: balances Map, updateBalances(), getBalance()                       |
| - IdempotencyGenerator: generateKey() (UUIDv4)                                    |
| - UIViews: renderOfflineBanner(), renderTradeResult(), renderPendingState()       |
+-----------------------------------------------------------------------------------+
                                          |
                      WIRELESS BOUNDARY: REST HTTP / JSON
                                          v
+-----------------------------------------------------------------------------------+
| WEB SERVICE TIER                                                                  |
| - WebServiceRouter: routeAuthRequests(), routeRateRequests(), routeTradeRequests()|
| - AuthMiddleware: verifyJwt()                                                     |
| - IdempotencyMiddleware: intercept(), recordSuccess()                             |
| - TradeService: executeBuy(), executeSell(), fundWallet()                         |
| - NBPProxyService: fetchCurrentRates(), fetchHistoricalRates()                    |
| - AuthoritativeDbContext: beginTransaction(), commit(), rollback()                |
| - WalletRepository: getBalance(), updateBalanceAtomic()                           |
| - TransactionRepository: recordTransaction(), getHistoryByUser()                  |
| - IdempotencyRepository: findKey(), saveKey()                                     |
+-----------------------------------------------------------------------------------+
```

---

## 5. Database Design (ERD & Data Dictionary)

### 5.1. Entity-Relationship Diagram (ERD)

The database enforces strict third normal form (3NF) relational design with foreign key constraints, uniqueness rules, and check constraints to prevent race conditions or balance corruption.

**ERD Relationship Structure:**

```text
[USERS] 1 ----- 0..* [WALLETS]           (1 User owns multiple Currency Wallets)
[USERS] 1 ----- 0..* [TRANSACTIONS]       (1 User initiates multiple Transactions)
[USERS] 1 ----- 0..* [IDEMPOTENCY_KEYS]   (1 User generates multiple Idempotency Keys)
[IDEMPOTENCY_KEYS] 1 ----- 0..1 [TRANSACTIONS] (Each Trade references unique Idempotency Key)
```

### 5.2. Data Dictionary & Table Definitions

#### Table 1: `USERS`

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY, AUTOINCREMENT | Unique internal user identifier |
| `email` | VARCHAR(255) | UNIQUE, NOT NULL | User login and contact email |
| `password_hash` | VARCHAR(255) | NOT NULL | BCrypt hashed password (cost factor 10) |
| `full_name` | VARCHAR(255) | NOT NULL | Legal / display name of user |
| `created_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | Account registration timestamp |
| `updated_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | Profile modification timestamp |

#### Table 2: `WALLETS`

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY, AUTOINCREMENT | Unique wallet record ID |
| `user_id` | INTEGER | FOREIGN KEY -> USERS(id) ON DELETE CASCADE | Owning user ID |
| `currency_code` | VARCHAR(3) | NOT NULL (PLN, EUR, USD, GBP, CHF) | ISO 4217 3-letter currency code |
| `balance` | NUMERIC(14, 4) | NOT NULL, CHECK (balance >= 0) | Authoritative balance (strictly non-negative) |
| `updated_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | Last balance update timestamp |

#### Table 3: `TRANSACTIONS`

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY, AUTOINCREMENT | Authoritative ledger transaction ID |
| `user_id` | INTEGER | FOREIGN KEY -> USERS(id) ON DELETE CASCADE | Initiating user ID |
| `transaction_type` | VARCHAR(10) | NOT NULL, CHECK (type IN ('FUND','BUY','SELL')) | Nature of transaction |
| `source_currency` | VARCHAR(3) | NOT NULL | Debited currency code |
| `source_amount` | NUMERIC(14, 4) | NOT NULL, CHECK (amount > 0) | Total amount debited |
| `target_currency` | VARCHAR(3) | NOT NULL | Credited currency code |
| `target_amount` | NUMERIC(14, 4) | NOT NULL, CHECK (amount > 0) | Total amount credited |
| `exchange_rate` | NUMERIC(10, 6) | NOT NULL | Authoritative NBP rate applied |
| `idempotency_key` | VARCHAR(64) | UNIQUE, FOREIGN KEY -> IDEMPOTENCY_KEYS(key) | Client operation token |
| `executed_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | Server transaction commit time |

#### Table 4: `IDEMPOTENCY_KEYS`

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `key` | VARCHAR(64) | PRIMARY KEY | Client-generated UUIDv4 token |
| `user_id` | INTEGER | FOREIGN KEY -> USERS(id) | User who generated the key |
| `request_path` | VARCHAR(255) | NOT NULL | Endpoint targeted (e.g. `/api/trade/buy`) |
| `request_hash` | VARCHAR(64) | NOT NULL | SHA-256 payload checksum for mismatch detection |
| `status_code` | INTEGER | NOT NULL | Committed HTTP response code (200, 400) |
| `response_body` | TEXT | NOT NULL | Exact JSON response body cached for replay |
| `created_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | First processing timestamp |
| `expires_at` | TIMESTAMP | NOT NULL | 24-hour expiration timestamp |

---

## 6. System Architecture & Logical Data Flow

### 6.1. Architecture Overview & Communication Path

```text
[Mobile Client App] <====== Wireless Link (Drops, Latency, 5.0s Timeout) ======> [Express Web Service Gateway]
  - UI Views & Store                                                                - Auth Guard (JWT)
  - NetInfo Observer                                                                - Idempotency Middleware
  - SQLite Rate Cache                                                               - NBP Rate Proxy
                                                                                          |
                                           +----------------------------------------------+
                                           |                                              |
                                           v                                              v
                              [Authoritative Database]                           [NBP Public API]
                              - Users, Wallets (ACID)                            - Tables A & C Rates
                              - Transactions & Keys
```

### 6.2. Authoritative Decision Marker

> **Authoritative Marker:** The **Server-Side Database & Trade Execution Service** is the sole authoritative decider of operation success. The mobile client is an untrusted node and never deducts funds optimistically. An action is confirmed only upon receiving an authoritative HTTP 200 receipt or by discovering the outcome via idempotency lookup after reconnection.

### 6.3. Sequence Flows

#### Flow A: Safe Read (Rate Fetching with Cache Fallback)

1. Mobile App requests `GET /api/rates/latest` with Bearer JWT.
2. Server inspects in-memory cache. If fresh (< 1h), returns rates immediately (< 50ms). If expired, queries NBP API, refreshes cache, and responds with HTTP 200 + server timestamp.
3. Mobile Client saves rates to local storage and updates UI with a green *"Live NBP Rates"* badge.
4. If offline or network drops, Mobile HTTP client catches error, loads rates from local storage, and displays an amber *"Offline — Rates cached at HH:mm:ss"* warning.

#### Flow B: Authoritative Write (Currency Purchase with Idempotency Protection)

1. User enters purchase amount (e.g., 100 EUR) and taps "Buy EUR".
2. Client disables button, starts 5.0s timer, generates UUIDv4 `X-Idempotency-Key: K1`, and sends `POST /api/trade/buy`.
3. Server `IdempotencyMiddleware` queries DB. If `K1` exists, it immediately replays stored response.
4. If `K1` is new, `TradeService` initiates an ACID transaction: verifies PLN balance, deducts 435.55 PLN, credits 100 EUR, writes to `TRANSACTIONS`, stores response in `IDEMPOTENCY_KEYS`, and commits.
5. Server returns HTTP 200 OK + Trade Receipt JSON. Client cancels timer, updates local balance display, and shows success modal.

#### Flow C: Interrupted Action & Authoritative Outcome Discovery

1. Client sends `POST /api/trade/buy` with `Key: K2`. Server executes trade and commits to DB.
2. **Wireless connection drops before HTTP 200 response reaches mobile device!**
3. Client socket timer expires at 5.0s. Client records intent locally as `PENDING_VERIFICATION` with key `K2`.
4. Upon network restoration, `NetworkObserver` triggers sync: Client re-submits `POST /api/trade/buy` with **identical key `K2`**.
5. Server identifies `K2` in `IDEMPOTENCY_KEYS`. It **skips trade execution** (zero double charge!) and returns the stored 200 OK receipt.
6. Client reconciles wallet store with receipt and notifies user: *"Transaction confirmed: 100 EUR purchased."*

---

## 7. Project Implementation Plan

| Stage | Description & Key Milestones | Target Milestone | Responsibility |
| :--- | :--- | :--- | :--- |
| **Stage 1** | Requirements analysis, conceptual design, M1 report, UML & ERD diagrams. | Week 04 (M1 Checkpoint) | Student Team |
| **Stage 2** | Database initialization, Web Service skeleton (Express + TypeScript + JWT). | Week 05–06 | Student Team |
| **Stage 3** | NBP API integration, server caching, and wallet business logic. | Week 07–08 (M2 Prototype) | Student Team |
| **Stage 4** | Mobile client UI foundation (React Native Expo, screens, navigation). | Week 08 (M2 Prototype) | Student Team |
| **Stage 5** | Network resiliency engine: 5.0s timeout, exponential retries, local cache. | Week 09–10 | Student Team |
| **Stage 6** | Idempotency deduplication engine, double-request prevention, ACID safety. | Week 11–12 | Student Team |
| **Stage 7** | Offline mode, status banners, reconnection sync, failure test suite. | Week 13 (M3 Application) | Student Team |
| **Stage 8** | End-to-end integration, user manual, presentation slides, live demo. | Week 14–15 (M4 Final) | Student Team |

---

## 8. Conclusions and Possible Extensions

### 8.1. Summary

The conceptual design for the Mobile Currency Exchange System establishes a robust architectural blueprint specifically engineered for unstable mobile networks. By combining client-side local caching with freshness cues, hard 5.0-second request timeouts, safe read retries, and server-side idempotency deduplication, the system guarantees that user balances and exchange transactions remain authoritative and consistent.

### 8.2. Potential Extensions

- **Exchange Rate Alert Push Notifications:** Client registers target currency thresholds to receive push alerts via WebSockets or FCM when NBP rates reach favorable values.
- **Automated Limit Orders:** Users queue conditional trade intents that execute automatically on the server when exchange rates cross pre-set parameters.
- **Biometric Transaction Authorization:** Mobile client authenticates trade executions using device biometric hardware (Fingerprint / FaceID).
- **Multi-Region Relational Replication:** High-availability backend replication across cloud zones with automated failover.
