# Mobile Currency Exchange System (Network-Resilient)

> **Course:** Networking Issues in Mobile Systems  
> **Topic Choice:** Project A — Mobile Currency Exchange System  
> **Repository:** `RamazanBatbay/Networking-Issues-in-Mobile-Systems`  

---

## 📌 1. Executive Project Overview

The **Mobile Currency Exchange System** is an end-to-end, network-resilient mobile application paired with an authoritative web service and backend database. The system enables users to register, fund virtual accounts, inspect real-time and historical currency exchange rates sourced from the **National Bank of Poland (NBP) API**, and safely execute buy/sell currency transactions.

A primary requirement of this project is **explicit handling of unreliable mobile network connectivity** (high latency, packet loss, abrupt connection drops, offline browsing, and lost server acknowledgments).

---

## 🛠️ 2. Technology Stack & Communication Architecture

| Component | Technology | Rationale & Purpose |
| :--- | :--- | :--- |
| **Mobile Client** | React Native / Expo (TypeScript) | Cross-platform mobile client with local offline storage (AsyncStorage/SQLite), state management, network status listeners (`@react-native-community/netinfo`), and UI feedback. |
| **Web Service (API)** | Node.js + Express (TypeScript) | Authoritative business logic, validation, authentication (JWT), transaction execution, NBP API integration, and duplicate request protection (Idempotency Key engine). |
| **Database** | SQLite / PostgreSQL | Authoritative relational store for Users, Wallets, Transactions, and Idempotency Keys with strict ACID transactional consistency. |
| **External API** | National Bank of Poland (NBP API) | External data source for current (Table A/C) and historical foreign exchange rates (`http://api.nbp.pl/api/exchangerates/`). |
| **Protocol & Format** | RESTful HTTP/HTTPS (JSON) | Standardized client-server communication with custom headers (`X-Idempotency-Key`, `X-Client-Timestamp`). |

---

## 🏗️ 3. End-to-End System Architecture

```
                                      WIRELESS SEGMENT
[ Mobile App Client ] <-----------------------------------------> [ Cellular / Wi-Fi Network ]
  ├── UI / Screens                                                          │
  ├── Local Rate Cache (SQLite/Storage)                                    │ REST / HTTP
  ├── Network Status Observer (NetInfo)                                    │ (Timeout, Retry, Idempotency)
  └── Offline Queue & Sync Engine                                          ▼
                                                          [ Web Service Gateway (Express) ]
                                                            ├── Auth & Session Middleware
                                                            ├── Rate Service (NBP Proxy + Cache)
                                                            ├── Idempotency Engine
                                                            └── Wallet & Transaction Manager
                                                                     │            │
                                                      Authoritative  │            │ Rate Queries
                                                      ACID Reads/    │            │ & Fallback
                                                      Writes         ▼            ▼
                                                             [ Database ]   [ NBP External API ]
```

### 🛰️ Request Path Through Wireless Segment
1. **Initiation**: User triggers an action (e.g., rate fetch or currency buy/sell) on the Mobile Client.
2. **Pre-flight & Network Layer**:
   - The Mobile Network Manager checks connectivity (`NetInfo`).
   - For **Reads**: Checks local cache freshness. If valid, serves locally. If stale or uncached, dispatches HTTP `GET`.
   - For **Writes**: Generates a unique `X-Idempotency-Key` (UUIDv4) and records intent locally before transmitting HTTP `POST`.
3. **Wireless Transmission**: Transmits packet across Wi-Fi/Cellular (subject to latency, drops, timeouts).
4. **Web Service Gateway**:
   - Validates authentication token (JWT).
   - For **Data-Changing Requests**: Checks the `Idempotency-Keys` table. If the key exists, returns the stored authoritative outcome immediately without re-processing.
5. **Database Transaction**: Atomic ACID update to `Wallets` and `Transactions` tables.
6. **Response / Acknowledgement**: Web service returns JSON response with server timestamp.

---

## 🔑 4. Data Ownership Matrix

| Data Entity | Primary Owner / Source of Truth | Mobile Client Role | Synchronization Policy |
| :--- | :--- | :--- | :--- |
| **User Profile & Credentials** | Web Service Database | Stores Auth Token securely | Synced on Login |
| **Wallet Balances** | Web Service Database | Cached read-only display | Fetched on view, refreshed post-transaction |
| **Transaction History** | Web Service Database | Cached read-only list | Appended on verified server confirmation |
| **Live / Historical NBP Rates** | National Bank of Poland (NBP API) | Server proxies & caches; Mobile caches locally | Read-through cache with timestamp cues |
| **Pending Write Intents** | Mobile Client Local Queue | Creates & maintains intent until confirmed | Flushed upon network restoration |

---

## 🗺️ 5. User Journeys

### 🟢 Normal User Journeys

#### Journey 1: User Registration, Login & Simulated Funding
1. User opens app and fills out registration form.
2. Client sends `POST /api/auth/register`. Web service creates user account and initial PLN wallet balance (0.00 PLN).
3. User logs in; client receives JWT token.
4. User initiates simulated funding (e.g., top-up 1,000 PLN via `POST /api/wallet/fund`).
5. Web service validates request, updates balance to 1,000 PLN, logs transaction, and returns updated balance.

#### Journey 2: Rate Inspection & Currency Exchange (Buy EUR)
1. User navigates to Rates tab. Client fetches latest exchange rates (`GET /api/rates/latest`).
2. Web service returns NBP rate (e.g., 1 EUR = 4.32 PLN) along with server retrieval timestamp.
3. User specifies purchase of 100 EUR and clicks "Buy EUR".
4. Client generates `Idempotency-Key: uuid-1234` and calls `POST /api/trade/buy`.
5. Web service verifies PLN balance (needs 432 PLN), deducts 432 PLN, credits 100 EUR, logs transaction, and responds with `200 OK`. Client displays success modal.

---

### 🔴 Interrupted User Journeys (Network Loss)

#### Interrupted Journey 1: Offline Rate Browsing (Connection Lost Before Request)
1. Mobile device drops connectivity (airplane mode / out of coverage).
2. User opens the Rates screen to check exchange rates.
3. Client network observer detects offline state, suppresses outward network call, and loads rates from local storage.
4. UI displays an **"Offline Mode — Data as of 2026-10-08 12:00 (Cached)"** banner.
5. Data-changing buttons (Buy/Sell) present an explicit warning or require offline explicit queuing.

#### Interrupted Journey 2: Currency Purchase During Network Loss (Lost Response / Uncertain Commit)
1. User clicks "Buy 100 EUR". Client attaches `Idempotency-Key: uuid-9999` and transmits request.
2. Web service receives request, updates database atomically (deducts PLN, credits EUR), but **wireless connection drops before HTTP response reaches the mobile client**.
3. Client request times out after 5.0 seconds (`ETIMEDOUT`). UI displays **"Network Interrupted — Verifying Transaction Status..."**.
4. Upon network restoration, client automatically retries the request using the **exact same `Idempotency-Key: uuid-9999`**.
5. Server identifies `uuid-9999` as already executed, skips wallet modification, and returns the original transaction confirmation.
6. Client updates UI with final success state without double-charging the user.

---

## ⚠️ 6. Initial Network Risk Matrix

| Risk ID | Network Risk Scenario | Impact | Mitigation / Design Strategy |
| :--- | :--- | :--- | :--- |
| **R1** | **Stale Exchange Rates** | User executes trade based on outdated NBP rates. | Display clear "Cached at [Timestamp]" indicator; server re-validates current NBP rate before final transaction execution. |
| **R2** | **Lost Response (Server Committed)** | User retries manually, potentially causing double charge if not idempotent. | Mandatory Client `Idempotency-Key` (UUIDv4) header on all data-changing endpoints; server deduplication table. |
| **R3** | **Request Timeout / High Latency** | App freezes or leaves user in unconfirmed state. | Enforce strict request timeout (e.g., 5.0s); show explicit loading & retry statuses; never claim success without ACK. |
| **R4** | **Abrupt Disconnection mid-session** | Partial local state updates causing inconsistency. | Local SQLite transactions; clear separation of local cache vs authoritative server confirmation. |

---

## 📅 7. Semester Project Roadmap (15 Lab Checkpoints)

- **M1 (Weeks 1–4): Analysis & Design Checkpoint [COMPLETED]**
  - [x] **Lab 01**: Project Setup, Architecture & Topic Decision ([lab01_architecture_and_risks.md](docs/lab01_architecture_and_risks.md))
  - [x] **Lab 02**: Requirements, Network Scenarios & INFORM Strategy Analysis ([lab02_requirements_and_network_scenarios.md](docs/lab02_requirements_and_network_scenarios.md))
  - [x] **Lab 03**: Use Cases, Classes, Data Flow & SEARCH Strategy Analysis ([lab03_modelling_and_data_flow.md](docs/lab03_modelling_and_data_flow.md))
  - [x] **Lab 04**: ERD, API Contract, Location Queries & Milestone M1 Submission ([lab04_erd_api_and_m1.md](docs/lab04_erd_api_and_m1.md))
  - [x] **M1 Final PDF Report**: [docs/M1_Conceptual_Design_Report.pdf](docs/M1_Conceptual_Design_Report.pdf)
  - [x] **M1 REST API Specification**: [docs/api_contract.md](docs/api_contract.md)
  - [x] **M1 Editable Diagrams**: [docs/diagrams/](docs/diagrams/)
- **M2 (Weeks 5–8): Working Client/Server Prototype [COMPLETED]**
  - [x] **Lab 05**: Web Service & Database Foundation ([lab05_service_and_database_foundation.md](docs/lab05_service_and_database_foundation.md))
    - Schema & SQLite database engine (`node:sqlite` WAL mode, strict foreign keys)
    - Complete Read Path (`GET /api/rates/latest` with 15m `Cache-Control` freshness cue)
    - Complete Write Path (`POST /api/wallet/fund` with `X-Idempotency-Key` deduplication)
    - Full currency trade write path (`POST /api/trade/buy` & `POST /api/trade/sell`)
    - Service boundary input validation & error reporting (400, 401, 409, 428)
    - 24-test automated integration test suite (`server/test_foundation.js`)
  - [x] **Lab 06**: Mobile Client and Service Communication ([lab06_client_service_communication.md](docs/lab06_client_service_communication.md))
    - Interactive mobile client application in `client/public/` (smartphone frame, rates, trade, wallet)
    - Representative Read path (`GET /api/rates/latest`) with live/cached cues & loading spinner
    - Representative Write path (`POST /api/trade/buy` & `fund`) with client-generated `X-Idempotency-Key`
    - Explicit error state distinction: Validation Failure (HTTP 400) vs. Network Unavailable
    - Network link simulator (`🟢 Online`, `🟡 Slow 3G`, `🔴 Offline`)
    - 22-test automated mobile client test suite (`client/test_client_communication.js`)
  - [x] **Lab 07**: Registration, Login and Authorisation ([lab07_registration_login_and_authorisation.md](docs/lab07_registration_login_and_authorisation.md))
    - Mobile UI Login, Registration, Sign Out, and `History` tab (`client/public/`)
    - Caller identification via HS256 JWT + DB user verification (`GET /api/auth/me`)
    - Strict per-user isolation (`authorizeOwner` anti-IDOR `403`, caller-scoped `idempotency_keys`, user-scoped `GET /api/transactions/history`)
    - Signed-in offline view preserving cached snapshots while blocking writes without inventing operations
    - 29-test automated auth & access-control test suite (`tests/test_lab07_auth.js`)
  - [x] **Lab 08 & M2 Prototype**: External NBP Data & Mobile Transactions ([lab08_external_data_and_m2.md](docs/lab08_external_data_and_m2.md))
    - Live National Bank of Poland API integration (`Tables A & C` current + `Table A` historical series)
    - SQLite caching (`rates_cache` & `rates_history_cache`) with documented seeded test substitute
    - Explicit external-data failure handling (`503 EXTERNAL_DATA_UNAVAILABLE` & fallback cues) shown in client UI
    - Client SVG historical trend chart (`7D` / `15D` / `30D`) and `🌐 NBP: OK / Down` outage simulator
    - 26-test automated NBP & M2 prototype test suite (`tests/test_lab08_nbp_m2.js`)
- **M3 (Weeks 9–13): Network-Resilient Application [IN PROGRESS]**
  - [x] **Lab 09**: Transactions & Consistency ([lab09_transactions_and_consistency.md](docs/lab09_transactions_and_consistency.md))
    - Atomic SQLite `BEGIN IMMEDIATE` multi-wallet swaps with `ROUND(..., 4)` precision & `busy_timeout = 5000`
    - Monotonic wallet `version` stamps & `409 STALE_WALLET_VERSION` optimistic break protection
    - Competing concurrent request serialization (zero overdraft under parallel `Promise.all` BUY/SELL races)
    - 16-test automated consistency & concurrency test suite (`tests/test_lab09_consistency.js`)
  - [ ] **Lab 10**: Timeout, Loss, Errors and Retry
  - [ ] **Lab 11**: Local Cache and Offline Mode
  - [ ] **Lab 12**: Reconnection and Synchronisation
  - [ ] **Lab 13**: Network-Failure Testing and M3 Submission
- **M4 (Weeks 14–15)**: Integrated Final System, Testing Evidence Table, User Manual, Presentation, Live Demonstration.

---

## 📁 8. Repository Organization

```
.
├── .gitignore                                   # Ignore secrets (.env), SQLite databases (*.db), node_modules
├── README.md                                    # Primary project overview & lab documentation
├── docs/                                        # Architectural reports, diagrams, and templates
│   ├── M1_Conceptual_Design_Report.pdf          # Official M1 Submission PDF (Template formatted)
│   ├── api_contract.md                          # Comprehensive REST API Specification
│   ├── lab01_architecture_and_risks.md          # Lab 01 architecture & risk document
│   ├── lab02_requirements_and_network_scenarios.md # Lab 02 requirements & network scenario matrix
│   ├── lab03_modelling_and_data_flow.md         # Lab 03 use cases, class diagrams & sequence flows
│   ├── lab04_erd_api_and_m1.md                  # Lab 04 ERD, API contract & location queries
│   ├── lab05_service_and_database_foundation.md # Lab 05 Service & DB foundation & query cost analysis
│   ├── lab06_client_service_communication.md    # Lab 06 Client communication & agent architecture analysis
│   ├── lab07_registration_login_and_authorisation.md # Lab 07 Auth, access control & DATA ON AIR analysis
│   ├── lab08_external_data_and_m2.md            # Lab 08 NBP API integration & M2 Prototype evidence
│   ├── lab09_transactions_and_consistency.md    # Lab 09 ACID consistency, races & disconnection analysis
│   └── diagrams/                                # Editable diagram files (Mermaid) + rendered SVGs
│       ├── architecture_overview.mermaid / .svg
│       ├── class_diagram.mermaid
│       ├── erd.mermaid / .svg
│       ├── sequence_read.mermaid
│       ├── sequence_recovery.mermaid
│       ├── sequence_write_idempotent.mermaid
│       └── use_case.mermaid / .svg
├── client/                                      # Mobile Client Application Tier
│   ├── package.json
│   ├── README.md                                # Client architecture & running instructions
│   ├── test_client_communication.js             # 22-test automated client communication test suite
│   ├── public/                                  # Mobile Web App (Served at http://127.0.0.1:3000)
│   │   ├── index.html                           # Smartphone UI mockup & screen layouts
│   │   ├── styles.css                           # Mobile-first stylesheet & animations
│   │   └── app.js                               # State, HTTP client, idempotency & error handling
│   └── src/services/apiClient.js                # Programmatic MobileApiClient class (Timeout 5s)
├── server/                                      # Authoritative Web Service & Relational Database Tier
│   ├── .env.example                             # Environment variable template
│   ├── package.json                             # Server scripts (start, seed, test)
│   ├── README.md                                # Server setup & endpoint documentation
│   ├── test_foundation.js                       # 24-test automated integration test suite
│   └── src/                                     # App, router, controllers, db, middleware, services
│   └── README.md
└── tests/                                       # Integration & Network-Failure Test Scripts
    ├── README.md
    ├── test_lab07_auth.js                       # 29-test Auth, IDOR & Access Control suite
    ├── test_lab08_nbp_m2.js                     # 26-test NBP live/history/503 & M2 prototype suite
    └── test_lab09_consistency.js                # 16-test ACID, rollback, version & race suite
```

