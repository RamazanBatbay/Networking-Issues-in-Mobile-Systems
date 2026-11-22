# Mobile Client Tier — Mobile Currency Exchange System

## 📌 Overview
Mobile Client Application for the Mobile Currency Exchange System built with modern mobile UI standards and programmatic HTTP client architecture.

The mobile client provides:
1. **Representative Read Screen (`Rates Tab`)**:
   - Queries `GET /api/rates/latest`.
   - Displays live NBP exchange rates (EUR, USD, GBP, CHF) against PLN.
   - Shows retrieval timestamp cue (*"Live NBP Rates • Updated [Time]"*) and cache indicator.
   - Renders animated loading spinners during network requests.
2. **Representative Write Screen (`Trade Tab`)**:
   - Executes currency purchases (`POST /api/trade/buy`) and sales (`POST /api/trade/sell`).
   - Generates client-side `X-Idempotency-Key` (UUIDv4) on each transaction attempt.
   - Shows button loading spinner while request is in flight.
   - Displays confirmed Authoritative Transaction Receipt modal on server commit.
3. **Wallet & Simulated Funding Screen (`Wallet Tab`)**:
   - Queries `GET /api/wallet/balances`.
   - Computes multi-currency portfolio breakdown in PLN.
   - Top-up modal for simulated PLN funding (`POST /api/wallet/fund`).
4. **Explicit Error Classification**:
   - **Validation Failure (HTTP 400/409/422)**: Insufficient balance, invalid currency, or negative amounts appear as an in-card amber validation box.
   - **Network Unavailable**: Loss of connection, server unreachable, or offline mode triggers the top red network alert banner with a "Retry" button.
5. **Interactive Network Simulator**:
   - Integrated toggle bar allowing instant simulation of `🟢 Online`, `🟡 Slow 3G (3.0s Latency)`, and `🔴 Offline`.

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
