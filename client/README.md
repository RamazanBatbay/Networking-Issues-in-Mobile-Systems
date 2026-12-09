# Mobile Client Tier — Mobile Currency Exchange System

## 📌 Overview
Mobile Client Application for the Mobile Currency Exchange System built with modern mobile UI standards and programmatic HTTP client architecture.

The mobile client provides:
1. **Authentication & Session Management (`Sign In / Register / Sign Out`)**:
   - Interactive Login and Registration modal (`POST /api/auth/login`, `POST /api/auth/register`).
   - Session persistence (`localStorage`) preserving the signed-in view and cached read-only snapshots across reloads or offline drops without ever inventing successful transactions.
   - Protected UI gates on `Trade`, `Wallet`, and `History` tabs when signed out (independently enforced at the service boundary).
2. **Representative Read Screen & NBP Historical Chart (`Rates Tab`)**:
   - Queries `GET /api/rates/latest` and `GET /api/rates/history?currency=...&days=...`.
   - Displays live NBP exchange rates (EUR, USD, GBP, CHF) against PLN and an SVG historical trend chart (`7D`, `15D`, `30D`).
   - Shows retrieval timestamp cue (*"Live NBP Rates • Updated [Time]"*), fallback substitute notices, and explicit **External NBP API Failure (`503`)** banners.
   - Renders animated loading spinners during network requests.
3. **Representative Write Screen (`Trade Tab`)**:
   - Executes currency purchases (`POST /api/trade/buy`) and sales (`POST /api/trade/sell`).
   - Generates client-side `X-Idempotency-Key` (UUIDv4) on each transaction attempt.
   - Shows button loading spinner while request is in flight.
   - Displays confirmed Authoritative Transaction Receipt modal on server commit.
   - Explicitly blocks trading when offline (*"Offline — Signed-In Read-Only Mode"*).
4. **Wallet & Simulated Funding Screen (`Wallet Tab`)**:
   - Queries `GET /api/wallet/balances`.
   - Computes multi-currency portfolio breakdown in PLN.
   - Top-up modal for simulated PLN funding (`POST /api/wallet/fund`).
5. **Personal Transaction Ledger (`History Tab`)**:
   - Queries `GET /api/transactions/history` scoped strictly to the signed-in user.
6. **Explicit Error Classification**:
   - **Validation Failure (`400`/`409`/`422`/`428`)**: Insufficient balance, invalid currency, or negative amounts appear as an in-card alert box.
   - **Authorisation Rejection (`401`/`403`)**: Expired/invalid tokens trigger re-authentication; forbidden actions display explicit rejection notices.
   - **Network Unavailable**: Loss of connection, server unreachable, or offline mode triggers the top red network alert banner with a "Retry" button.
7. **Interactive Network & External API Simulator**:
   - Integrated toggle bar allowing instant simulation of `🟢 4G`, `🟡 3G (3.0s Latency)`, `🔴 Off`, and `🌐 NBP: OK / Down` (upstream external-data outage simulation).

---

## 🚀 Quickstart & How to Run

### Option 1: Run via Web Service (Zero Installation)
Start the backend server, which automatically serves the mobile client:
```bash
cd server
node src/app.js
```
Open your browser and navigate to:
```
http://127.0.0.1:3000/
```

### Option 2: Run the Automated Mobile Communication Test Suite
To verify all 22 client communication tests (read paths, write paths, idempotency keys, validation failures, and network unavailability):
```bash
cd client
node test_client_communication.js
```

---

## 📁 Directory Structure
```
client/
├── package.json
├── test_client_communication.js # 22-test automated integration test suite
├── public/                      # Interactive mobile client web application
│   ├── index.html               # Mobile app layout & smartphone frame
│   ├── styles.css               # Responsive mobile-first stylesheet
│   └── app.js                   # Client-side state, HTTP client & error handling
└── src/
    └── services/
        └── apiClient.js         # Modular MobileApiClient class (Timeout 5s, Idempotency)
```
