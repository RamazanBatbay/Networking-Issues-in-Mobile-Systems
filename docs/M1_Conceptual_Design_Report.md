# PROJECT DOCUMENTATION TEMPLATE

**Subject:** Networking Issues in Mobile Systems  
**Part 1 – Conceptual Design**  
**Project Topic:** Mobile Currency Exchange System (Project A)  

---

## 1. General Information

- **Project Name:** Mobile Currency Exchange System (Network-Resilient)
- **Project Authors:** Student Team
- **Field of Study:** Computer Science / Mobile & Computer Networks
- **Year / Semester:** Academic Year 2026/2027 – Semester 5
- **Supervisor:** Academic Course Instructor
- **Submission Date:** Milestone M1 Checkpoint (Week 4)

---

## 2. Project Description

### 2.1. Project Objective
The goal of the project is to design, implement, and verify a network-resilient mobile currency exchange application integrated with a backend web service and database. The system enables users to register, log in, fund a simulated virtual currency account (PLN), view current and historical exchange rates retrieved from the **National Bank of Poland (NBP) API**, and safely execute buy and sell currency operations (e.g., EUR, USD, GBP, CHF).

A critical objective of the project is to guarantee **data integrity, system consistency, and robust user experience** under real-world mobile network challenges, including latency spikes, packet loss, abrupt connection drops, offline rate browsing, and unconfirmed server commits.

### 2.2. Project Scope
The system consists of three integrated tiers operating over a wireless boundary:

1. **Mobile Application (Client Tier)**:
   - User authentication interface (Registration, Login, JWT session storage).
   - Rate browsing interface (Live rates, historical trends, clear freshness cues, cached indicators).
   - Currency Trading interface (Buy/Sell operations with virtual balance checks).
   - Account Wallet & Transaction History views.
   - Network Resiliency Engine: Connectivity observer, local SQLite/storage caching, request timeout handlers, retry policy manager, and Idempotency Key generator.

2. **Web Service (Application & Integration Tier)**:
   - Authoritative business logic and input validation.
   - User identity, authorization, and password hashing (BCrypt + JWT).
   - NBP External API Proxy layer with rate caching and fallback mechanisms.
   - Trade execution service with atomic wallet balance updates.
   - Duplicate request protection mechanism utilizing server-side `Idempotency-Keys`.

3. **Database (Data Tier)**:
   - Relational database storing users, password hashes, wallet balances per currency, transaction ledgers, and idempotency key audit logs.

---

## 3. System Requirements

### 3.1. Functional Requirements

| ID | Function Name | Description | Priority |
| :--- | :--- | :--- | :--- |
| **F1** | User Registration | A new user can create an account with email, password, and personal details. | High |
| **F2** | User Authentication | User can log in securely to obtain a session token (JWT) and log out. | High |
| **F3** | Simulated Account Funding | User can top up their virtual base wallet balance (PLN) with simulated funds. | High |
| **F4** | Fetch Live Rates (NBP) | System fetches official exchange rates from Table A/C of the NBP API. | High |
| **F5** | Fetch Historical Rates | User can view historical rate trends for selected currencies over custom date ranges. | Medium |
| **F6** | Currency Buy Operation | User can convert base balance (PLN) into target currency (EUR, USD, etc.) at authoritative rate. | High |
| **F7** | Currency Sell Operation | User can convert held foreign currency back into PLN base currency. | High |
| **F8** | Wallet Balances Display | User can view balances for all supported currencies in their virtual wallet. | High |
| **F9** | Transaction History | User can review a detailed log of all past buy, sell, and funding transactions with timestamps and rates. | High |
| **F10** | Offline Rate Browsing | User can view cached exchange rates when device network connectivity is lost. | High |

---

### 3.2. Non-Functional & Mobile Network Requirements

| ID | Requirement Name | Description | Category | Measurable Target / Metric |
| :--- | :--- | :--- | :--- | :--- |
| **N1** | System Performance | Fast response under normal network conditions. | Performance | Response time ≤ 2.0 s (95th percentile). |
| **N2** | Request Timeout | Prevent client hanging on stalled mobile requests. | Network Resiliency | HTTP client timeout strictly set to **5.0 s**. |
| **N3** | Read Retry Policy | Safe automatic retries for idempotent read operations. | Network Resiliency | Up to 3 retries with exponential backoff (1s, 2s, 4s) for `GET` requests. |
| **N4** | Write Idempotency Protection | Prevent duplicate charges if response is lost after server commits. | Data Integrity | Client sends `X-Idempotency-Key` (UUIDv4) on all `POST` operations; server guarantees single execution. |
| **N5** | Local Cache & Freshness Cue | Cache read-only exchange rates locally to support offline inspection. | Offline Usability | Cache TTL: **15 minutes**; UI explicitly displays `"Cached at HH:mm:ss"` indicator when offline or serving cached rates. |
| **N6** | Connection State Detection | App automatically monitors device network state (cellular/Wi-Fi). | Mobile Network | UI displays an informative offline banner within **1.0 s** of connectivity loss. |
| **N7** | Reconnection Synchronization | Re-synchronize local wallet balance and transaction logs upon network recovery. | Synchronization | Sync completes automatically within **3.0 s** of network restoration. |
| **N8** | Security & Authorisation | Protect API endpoints against unauthorized access. | Security | JWT Bearer token authentication; HTTPS encryption; password hashing via BCrypt (salt factor 10). |

---

### 3.3. Safe Reads vs. Authoritative Writes

1. **Read Operations (`GET /rates`, `GET /wallet`, `GET /transactions`)**:
   - Safe and idempotent by definition (RFC 7231).
   - Safe to retry automatically over unconfirmed or dropped mobile links.
   - Served from local client cache when offline with clear freshness cues (`"Cached at HH:mm:ss"`).
2. **Data-Changing Write Operations (`POST /trade/buy`, `POST /trade/sell`, `POST /wallet/fund`)**:
   - Non-idempotent by default; alters authoritative financial balance.
   - Require authoritative backend database ACID commit.
   - Must never be retried silently without an identical `X-Idempotency-Key` (UUIDv4).

---

### 3.4. Architectural Policy on Offline Writes: Blocked vs. Queued

> **Design Choice: Financial data-changing operations are BLOCKED while offline.**

- **Rationale:** Exchange rates fluctuate dynamically based on market and NBP publications. Allowing silent background queuing of buy/sell orders while offline would execute transactions at stale or unexpected rates upon reconnection (currency arbitrage and slippage risk).
- **Enforcement:** The mobile client disables buy/sell buttons in offline mode and displays an informative dialog: *"Offline: Currency transactions require an active, authoritative connection to the exchange service."* In accordance with the project specification, the system never claims success without server confirmation.

---

### 3.5. Network-Failure Scenarios & Expected Outcomes Matrix

| Scenario | Trigger / Simulation | User-Visible State | Server Authoritative State | Expected Test Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **Loss before Read** | Offline before `GET /rates` | Displays cached rates + yellow `"Offline (Cached)"` banner | No request received | Rates render from cache without crashing |
| **Loss before Write** | Offline before `POST /trade` | "Buy" button blocked with offline notification | No DB transaction | Zero HTTP packets emitted; balances unchanged |
| **Loss after Write (Committed)** | Sever link during ACK transit | UI warns: `"Connection interrupted. Verifying..."` | DB committed trade + saved response for `Key` | Reconnection retry returns 200 OK without double deduction |
| **Loss after Write (Unreached)** | Drop uplink before server receives | UI notifies: `"Request unreached. Retrying..."` | DB untouched; key unseen | Retry commits trade exactly once |
| **Request Timeout** | Server latency > 5.0s | Spinner aborts at 5.0s; prompts retry | Socket aborted by client | Client times out at 5.0s ($\pm 200\text{ms}$) |
| **Delayed Response** | Latency 3.5s (< 5.0s) | Loading spinner for 3.5s, then normal success | Normal processing | Successfully completed without false timeout |
| **Read Retry (Backoff)** | Dropped packets on `GET` | Brief delay (~3.5s), then clean display | Receives attempt #3 | Exactly 3 retries (1s, 2s) logged before display |
| **Duplicate Request** | Repeated POST with identical Key | Displays normal success receipt | Skips deduction; returns stored receipt | Balance deducted exactly once |
| **Concurrent Requests** | Rapid double-tap on Buy | 1st succeeds; 2nd rejected or deduplicated | DB isolated transaction avoids overdraft | Balance never drops below zero |
| **Cached Freshness Cue** | Rate age > 15 min TTL | Yellow badge: `"Rates cached X min ago"` | NBP proxy returns fresh rate on refresh | Freshness cue properly alerts user to stale rates |
| **Reconnection Sync** | Offline $\to$ Online transition | Toast: `"Back online. Data synced"` | Returns latest balance and rates | Data updates within 3.0s of reconnect |

---

## 4. UML Diagrams

### 4.1. Use Case Diagram

```mermaid
flowchart TD
    User((Mobile User))
    NBP((NBP Public API))
    DB[(Authoritative DB)]

    subgraph Client Application Boundary
        UC1[F1: Register Account]
        UC2[F2: Login & Obtain JWT]
        UC3[F3: Simulated PLN Funding]
        UC4[F4: Browse Live Rates]
        UC5[F5: View Historical Trends]
        UC6[F6: Buy Currency]
        UC7[F7: Sell Currency]
        UC8[F8: View Multi-Currency Wallet]
        UC9[F9: View Transaction Ledger]
        UC10[F10: Inspect Offline Cached Rates]
        UC11[Reconnection & Outcome Discovery]
    end

    subgraph System Rules & Extensions
        UC_Auth<<include>>
        UC_Idempotent<<include>>
        UC_CacheCheck<<include>>
        UC_AtomicTx<<include>>
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    User --> UC6
    User --> UC7
    User --> UC8
    User --> UC9
    User --> UC10
    User --> UC11

    UC3 -.->|includes| UC_Auth
    UC6 -.->|includes| UC_Auth
    UC6 -.->|includes| UC_Idempotent
    UC6 -.->|includes| UC_AtomicTx
    UC7 -.->|includes| UC_Auth
    UC7 -.->|includes| UC_Idempotent
    UC7 -.->|includes| UC_AtomicTx

    UC4 -.->|includes| UC_CacheCheck
    UC4 <-->|proxy fetch| NBP
    UC5 <-->|proxy fetch| NBP

    UC1 <--> DB
    UC2 <--> DB
    UC3 <--> DB
    UC6 <--> DB
    UC7 <--> DB
    UC8 <--> DB
    UC9 <--> DB
    UC11 <--> DB
```

---

### 4.2. Class Diagram

```mermaid
classDiagram
    %% MOBILE CLIENT TIER
    class MobileApiClient {
        -String authToken
        -Integer timeoutMs = 5000
        -Integer maxRetries = 3
        +get(endpoint: String, options: RequestOptions): Promise~Response~
        +postWithIdempotency(endpoint: String, payload: Object, key: String): Promise~Response~
    }

    class NetworkObserver {
        -Boolean isConnected
        -String connectionType
        +subscribe(callback: Function): void
        +isOnline(): Boolean
        +triggerReconnectionSync(): void
    }

    class LocalRateCache {
        -Storage localStore
        -Number TTL_MS = 900000
        +saveRates(rates: RateData, timestamp: Date): Promise~void~
        +getCachedRates(): Promise~RateCacheEntry~
        +isStale(timestamp: Date): Boolean
    }

    class WalletStore {
        -Map~String, Decimal~ balances
        +updateBalances(newBalances: Map): void
        +getBalance(currency: String): Decimal
    }

    class IdempotencyGenerator {
        +generateKey(): String
    }

    class UIViews {
        +renderOfflineBanner(isOffline: Boolean, cachedAt: Date): void
        +renderTradeResult(receipt: TransactionReceipt): void
        +renderPendingRecoveryState(): void
    }

    MobileApiClient --> NetworkObserver : inspects state
    MobileApiClient --> IdempotencyGenerator : obtains key
    LocalRateCache <-- UIViews : reads offline
    WalletStore <-- MobileApiClient : syncs authoritative data

    %% WEB SERVICE BACKEND TIER
    class WebServiceRouter {
        +routeAuthRequests()
        +routeRateRequests()
        +routeTradeRequests()
    }

    class AuthMiddleware {
        +verifyJwt(req: Request, res: Response, next: NextFunction): void
    }

    class IdempotencyMiddleware {
        -IdempotencyRepository repo
        +intercept(req: Request, res: Response, next: NextFunction): void
        +recordSuccess(key: String, statusCode: Int, body: Object): Promise~void~
    }

    class TradeService {
        -WalletRepository walletRepo
        -TransactionRepository txRepo
        -NBPProxyService nbpService
        +executeBuy(userId: Int, currency: String, amount: Decimal, key: String): Promise~TradeReceipt~
        +executeSell(userId: Int, currency: String, amount: Decimal, key: String): Promise~TradeReceipt~
        +fundWallet(userId: Int, amountPln: Decimal): Promise~WalletBalances~
    }

    class NBPProxyService {
        -Cache serverCache
        +fetchCurrentRates(): Promise~List~Rate~~
        +fetchHistoricalRates(currency: String, days: Int): Promise~HistorySeries~
    }

    class AuthoritativeDatabaseContext {
        +beginTransaction(): DbTransaction
        +commitTransaction(): void
        +rollbackTransaction(): void
    }

    class WalletRepository {
        +getBalance(userId: Int, currency: String): Decimal
        +updateBalanceAtomic(tx: DbTransaction, userId: Int, currency: String, delta: Decimal): void
    }

    class TransactionRepository {
        +recordTransaction(tx: DbTransaction, record: TransactionRecord): Int
        +getHistoryByUser(userId: Int): List~TransactionRecord~
    }

    class IdempotencyRepository {
        +findKey(key: String): IdempotencyEntry
        +saveKey(key: String, userId: Int, path: String, status: Int, response: String): void
    }

    WebServiceRouter --> AuthMiddleware
    WebServiceRouter --> IdempotencyMiddleware
    IdempotencyMiddleware --> IdempotencyRepository
    WebServiceRouter --> TradeService
    TradeService --> NBPProxyService
    TradeService --> AuthoritativeDatabaseContext
    AuthoritativeDatabaseContext --> WalletRepository
    AuthoritativeDatabaseContext --> TransactionRepository
    AuthoritativeDatabaseContext --> IdempotencyRepository

    %% CROSS-TIER BOUNDARY
    MobileApiClient ..> WebServiceRouter : HTTP REST across Wireless Segment
```

---

## 5. Database Design (ERD)

### 5.1. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ WALLETS : owns
    USERS ||--o{ TRANSACTIONS : initiates
    USERS ||--o{ IDEMPOTENCY_KEYS : generates

    USERS {
        INTEGER id PK
        STRING email UK
        STRING password_hash
        STRING full_name
        DATETIME created_at
    }

    WALLETS {
        INTEGER id PK
        INTEGER user_id FK
        STRING currency_code
        DECIMAL balance
        DATETIME updated_at
    }

    TRANSACTIONS {
        INTEGER id PK
        INTEGER user_id FK
        STRING transaction_type "BUY / SELL / FUND"
        STRING source_currency
        DECIMAL source_amount
        STRING target_currency
        DECIMAL target_amount
        DECIMAL exchange_rate
        STRING idempotency_key UK
        DATETIME executed_at
    }

    IDEMPOTENCY_KEYS {
        STRING key PK
        INTEGER user_id FK
        STRING request_path
        INTEGER status_code
        TEXT response_body
        DATETIME created_at
    }
```

### 5.2. Data Dictionary & Types

1. **`USERS` Table**:
   - `id`: INTEGER, Primary Key, Auto-increment.
   - `email`: VARCHAR(255), Unique, Not Null.
   - `password_hash`: VARCHAR(255), Not Null (BCrypt).
   - `full_name`: VARCHAR(255), Not Null.
   - `created_at`: TIMESTAMP, Default Current Timestamp.

2. **`WALLETS` Table**:
   - `id`: INTEGER, Primary Key, Auto-increment.
   - `user_id`: INTEGER, Foreign Key references `USERS(id)`.
   - `currency_code`: VARCHAR(3), Not Null (e.g., 'PLN', 'EUR', 'USD', 'GBP').
   - `balance`: NUMERIC(14, 4), Not Null, Check (balance >= 0).
   - `updated_at`: TIMESTAMP.

3. **`TRANSACTIONS` Table**:
   - `id`: INTEGER, Primary Key, Auto-increment.
   - `user_id`: INTEGER, Foreign Key references `USERS(id)`.
   - `transaction_type`: VARCHAR(10), Not Null ('FUND', 'BUY', 'SELL').
   - `source_currency`: VARCHAR(3), Not Null.
   - `source_amount`: NUMERIC(14, 4), Not Null.
   - `target_currency`: VARCHAR(3), Not Null.
   - `target_amount`: NUMERIC(14, 4), Not Null.
   - `exchange_rate`: NUMERIC(10, 6), Not Null.
   - `idempotency_key`: VARCHAR(64), Unique, Foreign Key references `IDEMPOTENCY_KEYS(key)`.
   - `executed_at`: TIMESTAMP.

4. **`IDEMPOTENCY_KEYS` Table**:
   - `key`: VARCHAR(64), Primary Key (UUIDv4).
   - `user_id`: INTEGER, Foreign Key references `USERS(id)`.
   - `request_path`: VARCHAR(255), Not Null.
   - `status_code`: INTEGER, Not Null.
   - `response_body`: TEXT, Not Null.
   - `created_at`: TIMESTAMP, Default Current Timestamp.

---

## 6. System Architecture & Logical Data Flow

### 6.1. Module Interconnection & Wireless Boundaries

The system architecture is structured to maintain strict boundaries between client local state and server authoritative state:

- **Mobile Client Tier**:
  - React Native UI components render state supplied by local hooks/services.
  - Network Observer wraps HTTP clients (Axios / Fetch) with interceptors for header insertion (`X-Idempotency-Key`), timeout triggers (5.0s), and automatic retry loops.
  - Local Storage (AsyncStorage / SQLite) acts as a read-through cache for NBP rates and offline fallback storage.

- **Web Service Tier**:
  - REST Gateway endpoints handle request deserialization, JWT validation, and schema checking.
  - **Idempotency Guard**: Intercepts `POST` requests. If an `X-Idempotency-Key` has already been processed, it bypasses downstream business logic and directly returns the saved result payload.
  - **NBP Proxy Module**: Interacts with `http://api.nbp.pl/api/exchangerates/` to fetch rate tables A and C, caching responses locally on the server to prevent external API rate-limit bottlenecks.

```
 [ Mobile UI ] <---> [ Local Storage / Cache ]
       │
       ├── (Network Status Observer)
       │
       ▼ (Wireless Internet Boundary: Latency, Loss, Timeout 5s)
       │
 [ Web Service REST API Gateway ]
       ├── Auth Guard (JWT)
       ├── Idempotency Engine Guard
       ├── Exchange Rate Manager <---> [ NBP API Gateway ]
       └── Wallet & Trade Service
               │
               ▼
       [ Authoritative Relational DB ]
```

### 6.2. Normal Read Sequence Flow (`GET /api/rates/latest`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant MobileApp as Mobile Client
    participant LocalCache as Mobile Local Cache
    participant Server as Web Service API
    participant ServerCache as Server Rate Cache
    participant NBP as NBP Public API

    User->>MobileApp: Tap "Exchange Rates" Tab
    MobileApp->>Server: GET /api/rates/latest (Bearer JWT)
    
    critical Check Server Rate Cache
        Server->>ServerCache: getLatestCachedRates()
        alt Server Cache Hit (Age < 1 hour)
            ServerCache-->>Server: Cached Table A & C Rates
        else Server Cache Miss / Expired
            Server->>NBP: HTTP GET /api/exchangerates/tables/A/
            NBP-->>Server: 200 OK (Official Rates JSON)
            Server->>ServerCache: storeRates(rates, timestamp)
        end
    end

    Server-->>MobileApp: 200 OK { rates: [...], serverTime: "2026-10-23T15:00:00Z" }
    MobileApp->>LocalCache: saveRates(rates, serverTime)
    MobileApp->>User: Render rates table with green "Live" badge
```

### 6.3. Authoritative Write Sequence Flow (`POST /api/trade/buy`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant MobileApp as Mobile Client
    participant AuthGuard as Auth Middleware
    participant IdempGuard as Idempotency Middleware
    participant TradeSvc as Trade Execution Service
    participant DB as Authoritative Relational DB

    User->>MobileApp: Enter "100 EUR" -> Press "Buy EUR"
    MobileApp->>AuthGuard: POST /api/trade/buy (Key: "d9b2...", Body: { currency: "EUR", amount: 100 })
    AuthGuard->>IdempGuard: Valid JWT -> Forward request

    IdempGuard->>DB: SELECT * FROM idempotency_keys WHERE key = 'd9b2...'
    alt Key already exists (Duplicate Request)
        DB-->>IdempGuard: Existing record found
        IdempGuard-->>MobileApp: 200 OK (Cached Authoritative Response)
    else Key is new
        IdempGuard->>TradeSvc: executeTrade(...)
        critical ACID Transaction Execution
            TradeSvc->>DB: BEGIN TRANSACTION
            TradeSvc->>DB: Check balance & deduct 432.50 PLN
            TradeSvc->>DB: Credit 100.00 EUR
            TradeSvc->>DB: INSERT INTO transactions (...)
            TradeSvc->>DB: INSERT INTO idempotency_keys (...)
            TradeSvc->>DB: COMMIT TRANSACTION
        end
        TradeSvc-->>IdempGuard: TradeSuccessDTO
        IdempGuard-->>MobileApp: 200 OK + Trade Receipt JSON
    end
    MobileApp->>User: Display success confirmation modal
```

### 6.4. Interrupted Action & Authoritative Outcome Discovery Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant MobileApp as Mobile Client
    participant NetObserver as Network Observer
    participant Server as Web Service API
    participant DB as Authoritative Relational DB

    User->>MobileApp: Confirm "Buy 100 EUR"
    MobileApp->>Server: POST /api/trade/buy (Key: "k-999")
    Server->>DB: COMMIT TRANSACTION (PLN deducted, EUR credited, key 'k-999' stored)
    
    Note over MobileApp,Server: ⚡ WIRELESS LINK DROPS! Response lost in flight.
    Server--xMobileApp: 200 OK dropped by cellular network!

    MobileApp->>MobileApp: Timeout at 5.0s -> Save intent { key: "k-999", state: "PENDING" }
    MobileApp->>User: Show warning banner: "Network lost. Transaction pending verification..."

    Note over User,NetObserver: Device regains connection
    NetObserver->>MobileApp: OnNetworkRestored (online = true)
    
    critical Outcome Discovery Sequence
        MobileApp->>Server: POST /api/trade/buy (Retry with SAME Key: "k-999")
        Server->>DB: SELECT * FROM idempotency_keys WHERE key = 'k-999'
        DB-->>Server: Stored outcome found (status = 200)
        Note over Server: Server SKIPS balance deduction (Zero duplicate trade!)
        Server-->>MobileApp: 200 OK (Original Trade Receipt JSON)
    end

    MobileApp->>MobileApp: Clear pending intent; update wallet store
    MobileApp->>User: Show success checkmark: "Transaction confirmed: 100 EUR purchased."
```

### 6.5. Authoritative Decision Marker
- **Authoritative Decider:** The **Server-Side Database and Trade Execution Service** is the sole decider of transaction success.
- **Client Role:** The mobile client is an untrusted consumer of state. It never performs optimistic financial deductions. An operation is only confirmed when backed by a verified HTTP 200 OK receipt or stored idempotency record.

### 6.6. Service Operations & REST API Contract Outline

The Web Service exposes a RESTful JSON API secured with JWT Bearer authentication. All data-changing requests mandate an `X-Idempotency-Key` (UUIDv4) header.

| Endpoint | Method | Auth | Idempotency Key | Description |
| :--- | :---: | :---: | :---: | :--- |
| `/api/auth/register` | `POST` | No | Optional | Register new user account; initializes empty wallet (`0.00 PLN`). |
| `/api/auth/login` | `POST` | No | No | Authenticate user; returns signed JWT session token (24h). |
| `/api/rates/latest` | `GET` | No | No | Fetch official NBP Table A & C foreign exchange rates with server timestamp. |
| `/api/rates/history` | `GET` | No | No | Retrieve 7-day / 30-day historical exchange rate series. |
| `/api/wallet/balances` | `GET` | Yes | No | Fetch multi-currency wallet balances and total portfolio value in PLN. |
| `/api/wallet/fund` | `POST` | Yes | **Required** | Fund simulated base account with virtual PLN. |
| `/api/trade/buy` | `POST` | Yes | **Required** | Convert PLN to target foreign currency (EUR, USD, GBP, CHF). |
| `/api/trade/sell` | `POST` | Yes | **Required** | Convert foreign currency back into PLN base currency. |
| `/api/transactions/history` | `GET` | Yes | No | Fetch chronological transaction audit ledger with rates and idempotency keys. |

*(For complete schemas, request/response payloads, and error codes, see `docs/api_contract.md`)*.

---

## 7. Project Implementation Plan

| Stage | Description | Deadline / Milestone | Responsible Person |
| :--- | :--- | :--- | :--- |
| **Stage 1** | Requirements analysis, conceptual design, M1 report, UML & ERD creation. | Week 04 (M1) | Student Team |
| **Stage 2** | Database setup, Web Service baseline (Express + TypeScript + JWT + SQLite). | Week 06 | Student Team |
| **Stage 3** | Integration of NBP API rate proxying, caching, and wallet business logic. | Week 07 | Student Team |
| **Stage 4** | Mobile application baseline layout, authentication flow, and rate browsing UI. | Week 08 (M2) | Student Team |
| **Stage 5** | Network layer implementation: 5s timeout, exponential backoff retries, local cache. | Week 10 | Student Team |
| **Stage 6** | Idempotency engine integration, double-request protection, transaction safety. | Week 11 | Student Team |
| **Stage 7** | Offline state detection, offline rate browsing, reconnection sync engine. | Week 13 (M3) | Student Team |
| **Stage 8** | Network failure simulation testing (proxy drops, slow responses, duplicate POSTs). | Week 14 | Student Team |
| **Stage 9** | Final integration, user manual, presentation slides, and live demonstration. | Week 15 (M4) | Student Team |

---

## 8. Conclusions and Possible Extensions

### 8.1. Summary
The proposed architecture for the Mobile Currency Exchange System addresses the key challenges of mobile networking. By combining **client-side caching with freshness cues**, **strict 5.0-second request timeouts**, **safe read retries**, and **server-side idempotency deduplication**, the system ensures that user funds and exchange transactions remain authoritative and consistent, even across unstable mobile wireless links.

### 8.2. Potential Future Extensions
1. **Push Notifications**: Real-time notifications when target currency rates hit user-defined alert thresholds.
2. **Limit Orders / Automated Exchange**: Allowing users to queue exchange intents that execute automatically when NBP rates reach specified values.
3. **Multi-Region Database Replication**: Enhancing backend availability across multiple cloud regions for zero-downtime operations.
4. **Biometric Client Authentication**: Integrating Fingerprint / FaceID authentication for mobile transaction confirmation.

---

## 9. Sources

1. **National Bank of Poland (NBP) Web API Documentation**: `http://api.nbp.pl/`
2. **IETF RFC 7231**: *Hypertext Transfer Protocol (HTTP/1.1): Semantics and Content* (Section 8.1.3 Idempotent Methods).
3. **IETF Internet-Draft**: *The Idempotency-Key HTTP Header Field* (`draft-ietf-httpapi-idempotency-key-04`).
4. **React Native NetInfo Documentation**: `@react-native-community/netinfo`.
5. **Node.js & Express Security Best Practices**: `https://expressjs.com/en/advanced/best-practice-security.html`
