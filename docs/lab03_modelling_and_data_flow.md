# Lab 03 | Use Cases, Classes, Data Flow & SEARCH Strategy Analysis

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Networking-Issues-in-Mobile-Systems`  
**Milestone:** Towards M1 (Analysis & Design Checkpoint)

---

## 📚 1. Theoretical Analysis: The SEARCH Strategy & On-Demand Delivery

### 1.1. Search on Demand & Communication Timing
Under the **SEARCH strategy**, the mobile user does not proactively send periodic location or state updates to the network. Instead, the system delays finding the user until an incoming message or event actually arrives.
- **Timing Shift:** Work is shifted from continuous background reporting to the **moment of message delivery**.
- **Efficiency in Low-Traffic Regimes:** When incoming communication is rare, SEARCH avoids wasting mobile battery and radio channel capacity on updates that might never be used.
- **Trade-off / Downside:** The delivery time of an incoming message increases because the network must perform an active search (paging stations) before transmitting the payload.

---

### 1.2. Global, Regional (Local), and Staged Enquiry

| Enquiry Method | Operational Range | Traffic / Energy Cost | Delivery Latency (Rounds) | Failure / Miss Risk |
| :--- | :--- | :--- | :--- | :--- |
| **Global Enquiry** | Broadcasts query across all base stations in the entire system. | **High**: Contacts every station regardless of user trajectory. | **Low**: Guaranteed 1 sequential round if user is within network. | **Minimal**: Maximum coverage area. |
| **Local / Regional Enquiry** | Contacts only a restricted cluster of stations based on an estimated location. | **Low**: Restricts radio signaling to a few candidate cells. | **Low**: 1 sequential round if candidate guess is correct. | **High**: Completely misses the user if they moved outside the estimated zone. |
| **Staged Enquiry** | Multi-round: Begins with a small local candidate cluster; expands to remaining stations only upon a miss. | **Adaptive**: Low if the initial guess is correct; highest overall if it misses ($C_{local} + C_{global}$). | **Variable**: 1 round on hit; **2 or more sequential rounds** on a miss. | **Low**: Expands coverage until user is located. |

---

### 1.3. Worked Discussion: 5 Neighbouring Station Areas

Consider an operational area of 5 neighbouring stations: $\{S_1, S_2, S_3, S_4, S_5\}$.  
Suppose the system has an uncertain estimate that the user is located in $\{S_1, S_2\}$.

```
  [ S1 ] --- [ S2 ] --- [ S3 ] --- [ S4 ] --- [ S5 ]
   \_______/
  Local Guess
```

#### Comparison of Search Strategies:

| Strategy | Enquiries Sent | Sequential Rounds (Correct Guess: user in $S_1$ or $S_2$) | Sequential Rounds (Incorrect Guess: user in $S_3, S_4, \text{or } S_5$) |
| :--- | :---: | :---: | :---: |
| **Global Search** (All 5) | 5 | 1 round (User found) | 1 round (User found) |
| **Local Search** (Only $S_1, S_2$) | 2 | 1 round (User found) | 1 round (**Delivery Fails / Miss**) |
| **Staged Search** ($S_1, S_2 \to \text{Expand}$) | 2 (hit) / $2 + 3 = 5$ (miss) | 1 round (User found) | **2 rounds** (Round 1 miss $\to$ Round 2 hit) |

#### 🚨 Which would you use for a time-sensitive alert?
> **Answer: Global Search (or single-round broad regional search).**  
> For time-sensitive emergency alerts or high-priority messages, **delivery latency must be minimized**. A staged search risks an incorrect initial guess that adds a second sequential paging round, doubling the delivery delay. Global search provides a deterministic single-round delivery guarantee.

---

### 1.4. Check Understanding Answers

1. **Why can SEARCH save traffic when incoming messages are rare?**  
   *Answer:* Because the mobile device sends **zero proactive location reports** while idle. If no messages arrive for hours or days, zero wireless bytes are expended on location tracking.
2. **What makes a local search fail?**  
   *Answer:* A local search fails when the mobile user's actual physical position at the time of delivery lies **outside the boundaries of the estimated station cluster**.
3. **How can old INFORM data help without guaranteeing delivery?**  
   *Answer:* A historical INFORM report gives a spatial prior (last known cell and timestamp). Although user mobility degrades certainty over time, the system can use this prior to construct an **expanding search zone** or stage-1 candidate list, vastly reducing average search cost compared to a blind global search.

---

## 🎯 2. Complete UML Diagrams (Editable Mermaid)

### 2.1. UML Use Case Diagram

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

### 2.2. Mobile & Web Service Detailed Class Diagram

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

## 🔁 3. Sequence & Data Flow Diagrams

### 3.1. Normal Read Data Flow: Live Rate Inspection (`GET /api/rates/latest`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant MobileApp as Mobile Client
    participant LocalCache as Mobile Local Cache
    participant NetObserver as Network Observer
    participant Server as Web Service API
    participant ServerCache as Server Rate Cache
    participant NBP as NBP Public API

    User->>MobileApp: Tap "Exchange Rates" Tab
    MobileApp->>NetObserver: isOnline()
    NetObserver-->>MobileApp: true (Connected)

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

---

### 3.2. Authoritative Data-Changing Data Flow: Currency Buy (`POST /api/trade/buy`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant MobileApp as Mobile Client
    participant IdempGen as Idempotency Engine (Client)
    participant AuthGuard as Auth Middleware
    participant IdempGuard as Idempotency Middleware (Server)
    participant TradeSvc as Trade Execution Service
    participant DB as Authoritative Relational DB

    User->>MobileApp: Enter "100 EUR" -> Press "Buy EUR"
    MobileApp->>IdempGen: generateKey() -> UUIDv4 "d9b2..."
    MobileApp->>MobileApp: Lock UI button & start 5.0s timeout timer

    MobileApp->>AuthGuard: POST /api/trade/buy<br/>Header: X-Idempotency-Key: d9b2...<br/>Body: { currency: "EUR", amount: 100 }
    AuthGuard->>AuthGuard: Verify JWT signature & extract userId
    AuthGuard->>IdempGuard: Forward authenticated request

    IdempGuard->>DB: SELECT * FROM idempotency_keys WHERE key = 'd9b2...'
    alt Key already exists (Duplicate Request)
        DB-->>IdempGuard: Existing record found { status: 200, body: {...} }
        IdempGuard-->>MobileApp: 200 OK (Cached Authoritative Response)
    else Key is new (First Execution)
        DB-->>IdempGuard: null
        IdempGuard->>TradeSvc: executeTrade(userId, "EUR", 100, "d9b2...")
        
        critical ACID Transaction Execution
            TradeSvc->>DB: BEGIN TRANSACTION
            TradeSvc->>DB: SELECT balance FROM wallets WHERE user_id = 1 AND currency = 'PLN'
            DB-->>TradeSvc: balance = 1,000.00 PLN (Cost = 432.50 PLN -> Sufficient)
            TradeSvc->>DB: UPDATE wallets SET balance = balance - 432.50 WHERE currency = 'PLN'
            TradeSvc->>DB: UPDATE wallets SET balance = balance + 100.00 WHERE currency = 'EUR'
            TradeSvc->>DB: INSERT INTO transactions (type, source, target, rate, key) VALUES (...)
            TradeSvc->>DB: INSERT INTO idempotency_keys (key, user_id, status, body) VALUES (...)
            TradeSvc->>DB: COMMIT TRANSACTION
        end

        TradeSvc-->>IdempGuard: TradeSuccessDTO { txId: 88, newPln: 567.50, newEur: 100.00 }
        IdempGuard-->>MobileApp: 200 OK + Trade Receipt JSON
    end

    MobileApp->>MobileApp: Clear timeout timer & update local wallet balances
    MobileApp->>User: Display success confirmation modal
```

---

### 3.3. Interrupted Action & Authoritative Outcome Discovery Sequence

This diagram shows what happens when the network drops **after the server commits**, and how the client recovers without double deduction.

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
    
    Note over Server,DB: Server successfully processes and commits trade in DB!
    Server->>DB: COMMIT TRANSACTION (PLN deducted, EUR credited, key 'k-999' stored)
    
    Note over MobileApp,Server: ⚡ WIRELESS LINK DROPS! Response lost in flight.
    Server--xMobileApp: 200 OK dropped by cellular network!

    Note over MobileApp: Client timer hits 5000ms (HTTP Timeout)
    MobileApp->>MobileApp: Save pending intent locally { key: "k-999", state: "PENDING_CONFIRMATION" }
    MobileApp->>User: Show warning banner: "Network lost. Transaction pending verification..."

    Note over User,NetObserver: Device regains 4G connection
    NetObserver->>MobileApp: OnNetworkRestored (online = true)
    
    MobileApp->>User: Display toast: "Connection restored. Verifying pending trade..."
    
    critical Authoritative Outcome Discovery
        MobileApp->>Server: POST /api/trade/buy (Retry with SAME Key: "k-999")
        Server->>DB: SELECT * FROM idempotency_keys WHERE key = 'k-999'
        DB-->>Server: Stored outcome found: status = 200, txId = 88
        Note over Server: Server SKIPS balance deduction (Zero duplicate trade!)
        Server-->>MobileApp: 200 OK (Original Trade Receipt JSON)
    end

    MobileApp->>MobileApp: Clear pending intent; update wallet store with new balances
    MobileApp->>User: Show success checkmark: "Transaction confirmed: 100 EUR purchased."
```

---

## ⚖️ 4. Authoritative Decision Marker

| Question | Architectural Answer & System Rule |
| :--- | :--- |
| **Which component decides whether an action succeeded?** | **THE SERVER-SIDE DATABASE / TRANSACTION ENGINE IS THE SOLE AUTHORITATIVE DECIDER.** |
| **Can the Mobile Client assume success optimistically?** | **Strictly NO.** Under unreliable mobile links, optimistic UI state for financial transactions causes balance divergence. The mobile client only displays a confirmed balance or transaction after the server has returned an authoritative commit acknowledgment. |
| **What happens if communication fails mid-flight?** | The client records the action as `UNCONFIRMED_PENDING` with its unique `X-Idempotency-Key` and uses the discovery sequence above upon reconnection to determine the true state. |

---

## 📋 5. Requirement-to-Component Traceability Matrix

Every requirement established in Lab 02 is mapped to its UML Use Case, responsible mobile component, service module, and authoritative data store.

| Req ID | Requirement Summary | UML Use Case | Mobile Client Component | Web Service Component | Data Store / Boundary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **F1** | User Registration | UC1 | `RegisterScreen`, `MobileApiClient` | `AuthController`, `ValidationMiddleware` | `USERS` DB table |
| **F2** | JWT Authentication | UC2 | `LoginScreen`, `TokenSecureStore` | `AuthController`, `AuthMiddleware` | JWT issuance / Verification |
| **F3** | Simulated PLN Funding | UC3 | `FundingModal`, `MobileApiClient` | `TradeService`, `WalletRepository` | `WALLETS`, `TRANSACTIONS` |
| **F4** | Live NBP Rate Fetch | UC4 | `RatesScreen`, `LocalRateCache` | `RateController`, `NBPProxyService` | NBP Public API (Tables A & C) |
| **F5** | Historical Rate Series | UC5 | `RateChartScreen`, `MobileApiClient`| `RateController`, `NBPProxyService` | NBP Public API (`/exchangerates/`) |
| **F6** | Currency Buy Operation| UC6 | `TradeScreen`, `IdempGenerator` | `TradeService`, `IdempMiddleware` | `WALLETS`, `TRANSACTIONS`, `IDEMPOTENCY_KEYS` |
| **F7** | Currency Sell Operation| UC7 | `TradeScreen`, `IdempGenerator` | `TradeService`, `IdempMiddleware` | `WALLETS`, `TRANSACTIONS`, `IDEMPOTENCY_KEYS` |
| **F8** | Wallet Balances View | UC8 | `WalletOverviewScreen`, `WalletStore`| `WalletController`, `WalletRepository`| `WALLETS` DB table |
| **F9** | Transaction Audit Log | UC9 | `HistoryScreen`, `MobileApiClient` | `HistoryController`, `TxRepository` | `TRANSACTIONS` DB table |
| **F10**| Offline Rate Browsing | UC10 | `LocalRateCache`, `UIViews` | None (Client Offline Storage) | SQLite / AsyncStorage Local Cache |
| **N1** | Response $\le 2.0\text{s}$ | All | Network Performance Monitoring | Express fast-path caching | In-memory server cache |
| **N2** | 5.0s Request Timeout | UC3, UC6, UC7 | `MobileApiClient (timeout: 5000)` | Express socket timeout handler | Mobile HTTP client socket |
| **N3** | Safe Read Retries | UC4, UC5, UC8 | `MobileApiClient (backoff: 1s,2s,4s)`| None (Safe idempotent processing) | Read endpoints |
| **N4** | Idempotency Protection| UC6, UC7 | `IdempotencyGenerator (UUIDv4)` | `IdempotencyMiddleware` | `IDEMPOTENCY_KEYS` DB table |
| **N5** | Cache Freshness Cue | UC4, UC10 | `LocalRateCache (TTL 15m)` | `RateController (server timestamp)`| Mobile Local Cache metadata |
| **N6** | Offline Banner $\le 1\text{s}$| All | `NetworkObserver (@react-native/netinfo)`| None (Local device observation) | Device OS Network API |
| **N7** | Reconnection Sync | UC11 | `NetworkObserver`, `WalletStore` | `TradeService`, `WalletRepository` | Reconciliation endpoints |
| **N8** | Transaction Atomicity | UC6, UC7 | Transaction status listener | `AuthoritativeDatabaseContext` | Relational DB ACID Transactions |
