# Lab 04 | ERD, API Contract, Location-Dependent Queries & Milestone M1

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Networking-Issues-in-Mobile-Systems`  
**Milestone:** **M1 — Analysis & Design Checkpoint (Week 04)**  

---

## 📚 1. Theoretical Analysis: Location-Dependent & Item-Dependent Queries

### 1.1. Position as a Query Parameter vs. Query Subject
In mobile systems, location transforms traditional database queries into dynamic, context-aware operations:
- **Position as a Query Parameter:** The client coordinates $(x_0, y_0)$ serve as an input argument to a query filter (e.g., `"SELECT * FROM facilities WHERE distance(location, (x_0, y_0)) <= R"`). The target items (facilities, exchange kiosks, parking spaces) are stationary; the user is mobile.
- **Position as a Query Subject:** The system queries or tracks the mobile entity's location itself (e.g., `"WHERE is user U right now?"`).
- **Analogy to Currency Exchange (Project A):** While Project A does not require geospatial coordinates, it heavily utilizes **time-dependent state queries**. When querying exchange rates, the query parameter is the currency pair and temporal reference $T_{query}$. The returned rate is valid only relative to its official NBP publication time $T_{published}$.

---

### 1.2. Two Meanings of Distance: Straight-Line vs. Network Graph

```
  [Facility A] (Straight-line: 300m, Road: 4.5km across Bridge)
        ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ (Uncrossable River) ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~
                                                             [Bridge] 
  [User (x0, y0)]                                               │
        │                                                       │
        └────────────────── (Road Network) ─────────────────────┘
        │
  [Facility B] (Straight-line: 800m, Road: 900m on same bank)
```

1. **Straight-Line Distance (Euclidean Separation):**
   $$d_{\text{Euclidean}} = \sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}$$
   - Measures pure geometric displacement ignoring terrain, rivers, one-way streets, or obstacles.
   - Fast to compute in spatial indices (e.g., R-Tree / PostGIS bounding box).
2. **Street-Network Graph Distance:**
   $$d_{\text{Network}} = \min_{\text{paths } P} \sum_{e \in P} \text{weight}(e)$$
   - Computes shortest traversable path along a topological road graph using algorithms like Dijkstra or A*.
   - A facility 300 meters away across a river without a nearby bridge may require a 4.5 km drive, whereas a facility 800 meters away on the same bank takes only 900 meters.
   - **System Obligation:** The system must explicitly document its distance metric so users are not misled.

---

### 1.3. Position Freshness & Temporal Uncertainty

- When a service evaluates a location or rate query based on a stored position or cached rate, that data represents an observation from timestamp $T_{\text{obs}}$.
- As $\Delta t = T_{\text{current}} - T_{\text{obs}}$ grows:
  - In spatial systems: The user's uncertainty region expands: $R(t) = v_{\max} \cdot \Delta t$.
  - In currency exchange systems: The financial rate's validity degrades. Currency market volatility means a rate retrieved 45 minutes ago may no longer represent authoritative trade value.
- **Contract Rule:** Every response **must** include its observation/retrieval timestamp ($T_{\text{obs}}$) and a freshness indicator.

---

### 1.4. Worked Discussion: River, Bridge & Facility Ranking

Suppose a user is situated on the south bank of an uncrossable river with a single bridge located 2 km to the east:
- **Facility A** is on the north bank directly opposite the user:
  - Straight-line distance: **300 meters**.
  - Road network distance: $2.0\text{ km (to bridge)} + 0.3\text{ km (bridge)} + 2.0\text{ km (back west)} = \mathbf{4.3\text{ km}}$.
- **Facility B** is on the south bank (same bank as user):
  - Straight-line distance: **800 meters**.
  - Road network distance: $\mathbf{850\text{ meters}}$.
- **Facility C** is on the south bank further east:
  - Straight-line distance: **1.5 km**.
  - Road network distance: $\mathbf{1.6\text{ km}}$.

#### Ranking Comparison:
- Under **Straight-Line Distance**: Rank 1: **Facility A (300m)**, Rank 2: Facility B (800m), Rank 3: Facility C (1.5km).
- Under **Street-Network Distance**: Rank 1: **Facility B (850m)**, Rank 2: Facility C (1.6km), Rank 3: **Facility A (4.3km)**.
- **Effect of Movement:** If the user moves 2 km east towards the bridge, Facility A's road distance shrinks from 4.3 km to 2.3 km, altering the optimal ranking dynamically.

---

### 1.5. Check Understanding Answers

1. **What is missing from “find a facility within five units”?**  
   *Answer:* It lacks three essential specifications:
   - The **origin anchor point** (e.g., GPS coordinates, cell ID, or user reference).
   - The **distance metric and unit** (e.g., Euclidean kilometers, road-network travel distance in meters, or walking duration in minutes).
   - The **temporal freshness threshold** (the maximum acceptable age of the position input).
2. **Can two distance models disagree while both are correct?**  
   *Answer:* **Yes.** Euclidean straight-line distance and street-network graph distance measure different physical realities. Both calculations can be mathematically and logically correct within their respective models, yet yield completely different values and rankings.
3. **Why should the response state when its position input was obtained?**  
   *Answer:* Because mobile entities move over time. If a query evaluated the user's position from 20 minutes ago, the user may now be kilometers away, making the computed recommendations invalid or deceptive. Providing $T_{\text{obs}}$ allows the client to detect staleness and request a fresh fix.

---

## 🗄️ 2. Authoritative Database Design (ERD & Data Dictionary)

```mermaid
erDiagram
    USERS ||--o{ WALLETS : owns
    USERS ||--o{ TRANSACTIONS : initiates
    USERS ||--o{ IDEMPOTENCY_KEYS : generates

    USERS {
        INTEGER id PK "Auto-increment primary key"
        VARCHAR(255) email UK "Unique user login email"
        VARCHAR(255) password_hash "BCrypt hashed password (cost 10)"
        VARCHAR(255) full_name "User legal / display name"
        TIMESTAMP created_at "Account registration timestamp"
        TIMESTAMP updated_at "Account profile update timestamp"
    }

    WALLETS {
        INTEGER id PK "Auto-increment primary key"
        INTEGER user_id FK "References USERS(id) ON DELETE CASCADE"
        VARCHAR(3) currency_code "ISO 4217 code: PLN, EUR, USD, GBP, CHF"
        NUMERIC(14_4) balance "Currency balance, CHECK (balance >= 0)"
        TIMESTAMP updated_at "Last balance alteration timestamp"
    }

    TRANSACTIONS {
        INTEGER id PK "Auto-increment primary key"
        INTEGER user_id FK "References USERS(id) ON DELETE CASCADE"
        VARCHAR(10) transaction_type "CHECK in ('FUND', 'BUY', 'SELL')"
        VARCHAR(3) source_currency "ISO currency debited"
        NUMERIC(14_4) source_amount "Exact amount debited"
        VARCHAR(3) target_currency "ISO currency credited"
        NUMERIC(14_4) target_amount "Exact amount credited"
        NUMERIC(10_6) exchange_rate "Authoritative NBP rate applied"
        VARCHAR(64) idempotency_key UK "References IDEMPOTENCY_KEYS(key)"
        TIMESTAMP executed_at "Authoritative server commit timestamp"
    }

    IDEMPOTENCY_KEYS {
        VARCHAR(64) key PK "Client UUIDv4 token"
        INTEGER user_id FK "References USERS(id)"
        VARCHAR(255) request_path "API route: /api/trade/buy, etc."
        VARCHAR(64) request_hash "SHA-256 hash of JSON request body"
        INTEGER status_code "HTTP response status code: 200, 400"
        TEXT response_body "Stored JSON response payload"
        TIMESTAMP created_at "First processing timestamp"
        TIMESTAMP expires_at "Record expiry timestamp (24h TTL)"
    }
```

### 2.1. Strict Integrity Constraints
1. **Balance Non-Negativity:** `CONSTRAINT chk_positive_balance CHECK (balance >= 0)`.
2. **Unique User Wallets:** `CONSTRAINT uq_user_currency UNIQUE (user_id, currency_code)`.
3. **Idempotency Uniqueness:** `CONSTRAINT uq_tx_idempotency_key UNIQUE (idempotency_key)`.
4. **ACID Transaction Isolation:** Trade operations execute under `BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE`.

---

## 🌐 3. Authoritative Service API Contract Specification

All write endpoints mandate authentication via `Authorization: Bearer <JWT>` and duplicate protection via `X-Idempotency-Key: <UUIDv4>`.

### 3.1. Authentication Operations

#### `POST /api/auth/register`
- **Purpose:** Create new user account and initialize base wallet (0.00 PLN).
- **Request Body:**
  ```json
  {
    "email": "student@vizja.pl",
    "password": "Password123!",
    "fullName": "Student User"
  }
  ```
- **Responses:**
  - `201 Created`:
    ```json
    {
      "userId": 1,
      "email": "student@vizja.pl",
      "fullName": "Student User",
      "createdAt": "2026-11-01T13:00:00.000Z"
    }
    ```
  - `409 Conflict`: `{"error": "Email already registered."}`

#### `POST /api/auth/login`
- **Purpose:** Authenticate user and issue JWT token.
- **Request Body:** `{"email": "student@vizja.pl", "password": "Password123!"}`
- **Responses:**
  - `200 OK`: `{"token": "eyJhbGciOi...", "expiresIn": 86400, "userId": 1}`
  - `401 Unauthorized`: `{"error": "Invalid email or password."}`

---

### 3.2. Exchange Rates Operations (Proxying NBP)

#### `GET /api/rates/latest`
- **Purpose:** Return current exchange rates for EUR, USD, GBP, CHF against PLN.
- **Client Cache Freshness Header:** Returns `Cache-Control: public, max-age=900` (15 min).
- **Response `200 OK`:**
  ```json
  {
    "source": "National Bank of Poland (NBP API Table A & C)",
    "serverTime": "2026-11-01T13:15:00.000Z",
    "rates": [
      { "currency": "EUR", "code": "EUR", "buyRate": 4.3120, "sellRate": 4.3990, "midRate": 4.3555 },
      { "currency": "USD", "code": "USD", "buyRate": 3.9850, "sellRate": 4.0650, "midRate": 4.0250 },
      { "currency": "GBP", "code": "GBP", "buyRate": 5.1200, "sellRate": 5.2230, "midRate": 5.1715 },
      { "currency": "CHF", "code": "CHF", "buyRate": 4.5800, "sellRate": 4.6720, "midRate": 4.6260 }
    ]
  }
  ```

#### `GET /api/rates/history?currency=EUR&days=30`
- **Response `200 OK`:**
  ```json
  {
    "currency": "EUR",
    "startDate": "2026-10-02",
    "endDate": "2026-11-01",
    "dataPoints": [
      { "date": "2026-10-02", "rate": 4.2980 },
      { "date": "2026-11-01", "rate": 4.3555 }
    ]
  }
  ```

---

### 3.3. Simulated Wallet Funding

#### `POST /api/wallet/fund`
- **Headers:** `Authorization: Bearer <JWT>`, `X-Idempotency-Key: <UUIDv4>`
- **Request Body:** `{"amountPln": 2500.00}`
- **Response `200 OK`:**
  ```json
  {
    "transactionId": 101,
    "transactionType": "FUND",
    "currency": "PLN",
    "amountFunded": 2500.00,
    "newBalance": 2500.00,
    "simulated": true,
    "executedAt": "2026-11-01T13:20:00.000Z"
  }
  ```

---

### 3.4. Currency Trading Operations (Buy & Sell)

#### `POST /api/trade/buy`
- **Headers:** `Authorization: Bearer <JWT>`, `X-Idempotency-Key: <UUIDv4>`
- **Request Body:**
  ```json
  {
    "targetCurrency": "EUR",
    "targetAmount": 100.00
  }
  ```
- **Responses:**
  - `200 OK` (Trade Executed or Deduplicated Result):
    ```json
    {
      "transactionId": 102,
      "transactionType": "BUY",
      "sourceCurrency": "PLN",
      "sourceAmountDeducted": 435.55,
      "targetCurrency": "EUR",
      "targetAmountCredited": 100.00,
      "appliedRate": 4.3555,
      "newBalances": {
        "PLN": 2064.45,
        "EUR": 100.00
      },
      "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "executedAt": "2026-11-01T13:25:00.000Z"
    }
    ```
  - `400 Bad Request`: `{"error": "Insufficient PLN balance for this transaction."}`
  - `422 Unprocessable Entity`: `{"error": "Invalid currency code or negative amount."}`

#### `POST /api/trade/sell`
- **Headers:** `Authorization: Bearer <JWT>`, `X-Idempotency-Key: <UUIDv4>`
- **Request Body:** `{"sourceCurrency": "EUR", "sourceAmount": 50.00}`
- **Response `200 OK`:** Returns updated balances with PLN credited and EUR deducted.

---

### 3.5. Wallet & Transaction History Ledgers

#### `GET /api/wallet/balances`
- **Response `200 OK`:**
  ```json
  {
    "userId": 1,
    "portfolioTotalPln": 2500.00,
    "wallets": [
      { "currency": "PLN", "balance": 2064.45 },
      { "currency": "EUR", "balance": 100.00 },
      { "currency": "USD", "balance": 0.00 },
      { "currency": "GBP", "balance": 0.00 },
      { "currency": "CHF", "balance": 0.00 }
    ],
    "lastSyncedAt": "2026-11-01T13:26:00.000Z"
  }
  ```

#### `GET /api/transactions/history`
- **Response `200 OK`:** Returns array of historical transactions ordered newest-first.

---

## 🛡️ 4. Stable Operation Identity & Recovery After Lost Response

### 4.1. The Duplicate Protection Protocol

```
Mobile Client                                           Web Service & DB
      │                                                         │
      │ 1. POST /trade/buy [X-Idempotency-Key: K1]              │
      ├────────────────────────────────────────────────────────>│
      │                                                         │ 2. Check key 'K1' in DB
      │                                                         │    - Not found!
      │                                                         │ 3. Execute ACID Transaction:
      │                                                         │    - Deduct 435.55 PLN
      │                                                         │    - Add 100.00 EUR
      │                                                         │    - Store receipt in IDEMPOTENCY_KEYS
      │                                                         │    - Commit DB
      │                   [⚡ NETWORK SEVERED]                  │
      │                 Response dropped in air                 │
      │ < - - - - - - - - - - - - - - - - - - - - - - - - - - - ┤
      │                                                         │
[Timer hits 5s: Timeout!]                                       │
[Intent saved: {K1, PENDING}]                                   │
      │                                                         │
      │ (Network Restored)                                      │
      │ 4. Retry POST /trade/buy [SAME Key: K1]                 │
      ├────────────────────────────────────────────────────────>│
      │                                                         │ 5. Check key 'K1' in DB
      │                                                         │    - KEY FOUND! Status = 200
      │                                                         │    - SKIP trade execution!
      │ 6. Return Stored 200 OK Receipt                         │
      │<────────────────────────────────────────────────────────┤
      │                                                         │
[UI confirms trade. Balance updated once!]                      │
```

### 4.2. Recovery Logic Under Network Scenarios
1. **Server committed, response lost:** Client retries using the exact identical `X-Idempotency-Key`. The server identifies the key, executes **zero** balance modifications, and immediately echoes back the stored HTTP 200 response. Total balance deductions = **1**.
2. **Server never received request:** Client retries using the same `X-Idempotency-Key`. The server finds no record in `IDEMPOTENCY_KEYS`, executes the trade cleanly once, and commits. Total balance deductions = **1**.
3. **Different payload with same key:** If an attacker or bug reuses `K1` with different parameters, the server computes `SHA-256(body)`, detects a checksum mismatch against `request_hash`, and rejects the call with `409 Conflict: Idempotency Key Reused with Different Payload`.

---

## 🏁 5. Evidence Checklist for Milestone M1 Submission

- [x] **General Information & Scope:** Full project overview, technology breakdown, and student metadata.
- [x] **Requirements:** Functional (F1–F10) & Non-Functional (N1–N8) with measurable thresholds (5s timeout, 15m TTL, 3x backoff).
- [x] **Safe Reads vs Authoritative Writes:** Formal distinction and offline write blocking policy justified.
- [x] **UML Use Case Diagram:** Full actor and dependency mappings with `<<include>>` logic.
- [x] **Class Diagram:** Mobile and backend tier classes, types, access modifiers, and cross-tier boundaries.
- [x] **Database Design (ERD):** Relational schema with entities, primary/foreign keys, check constraints, and data dictionary.
- [x] **System Architecture & Data Flow:** Detailed diagrams for read flow, write flow, and interrupted recovery flow.
- [x] **API Contract:** Comprehensive REST endpoint specification with headers and schemas.
- [x] **Failure Scenarios Matrix:** 11 scenarios covering drops, timeouts, retries, and deduplication.
- [x] **Editable Diagrams:** Stored in `docs/diagrams/` as standalone Mermaid files.
- [x] **PDF Report:** Rendered as `docs/M1_Conceptual_Design_Report.pdf` matching the official template.

