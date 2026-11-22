# Lab 06 | Mobile Client & Service Communication and Data Service Agents

**Course:** Networking Issues in Mobile Systems  
**Project Topic:** Project A — Mobile Currency Exchange System  
**Repository:** `RamazanBatbay/Network-Issues-in-Mobile`  
**Milestone:** Towards M2 (Working Client/Server Prototype)  

---

## 📚 1. Theoretical Analysis: Client, Base Station and Agent (Slides 9–10)

### 1.1. Where the Conventional Client–Server Architecture Strains
In traditional distributed systems, clients communicate directly with servers across homogeneous, reliable, fixed broadband links. In a mobile environment, communication splits into two starkly contrasting segments:

```
[ Mobile Client ] <==== WIRELESS SEGMENT ====> [ Base Station / AP ] <==== FIXED BROADBAND ====> [ Remote Servers ]
                     - Low bandwidth / Jitter                             - High bandwidth
                     - Packet drops / Handover                            - Reliable TCP / Low loss
                     - High energy / Radio cost                           - Low latency
```

* **Wireless Segment Bottleneck:** Every request–response round trip forces the mobile radio to transition from idle to high-power state, expending significant battery and occupying scarce wireless channel slots.
* **Disconnection Fragility:** If a mobile device crosses a cell boundary or suffers a momentary coverage dip during a multi-step query, the entire TCP connection terminates, requiring costly end-to-end retransmission.
* **Mobility / Rerouting Penalty:** Moving while a large response is in transit forces the network to route packets across multiple base stations or drop them entirely.

---

### 1.2. The Role of the Agent (Slide 10 Analysis)
Slide 10 introduces an **Agent** placed between the base station and backend/external servers:

```
                                            FIXED BROADBAND NETWORK
                                       ┌───────────────────────────────┐
[ Mobile Client ]       [ Base Station ]       [ AGENT ]         [ DB / External APIs ]
       │                       │                   │                        │
       ├─ (1) Task Request ───>│                   │                        │
       │  [Single Wireless RT] ├──────────────────>│                        │
       │                       │                   ├── (2) Lookup 1 ───────>│
       │                       │                   │<─ (3) Result 1 ────────┤
       │                       │                   ├── (4) Lookup 2 ───────>│
       │                       │                   │<─ (5) Result 2 ────────┤
       │                       │                   ├── (6) Lookup 3 ───────>│
       │                       │                   │<─ (7) Result 3 ────────┤
       │<─ (8) Compact Answer ─┤<──────────────────┤ (Aggregates & Filters)
```

* **Purpose:** Transfer traffic and repeated exchanges from the fragile wireless segment onto the robust, high-speed fixed broadband network.
* **Responsibilities:**
  1. **Query Aggregation:** Accepts a single high-level user intent from the mobile device and fans out multiple low-level database or external API queries across broadband.
  2. **Filtering & Compression:** Filters raw backend datasets (e.g., massive NBP XML/JSON tables) and returns only the concise, relevant data points to the mobile client.
  3. **Result Caching & Disconnection Shielding:** If the mobile client drops connection mid-flight, the agent holds the result on the fixed network until reconnection, eliminating redundant backend processing.

---

### 1.3. Worked Discussion: 3 Related Server Lookups (With vs. Without Agent)

Suppose a currency exchange user needs three related pieces of data: (1) Current EUR rate, (2) User's PLN wallet balance, and (3) Last 5 EUR transactions.

| Metric | Without Agent (Direct Phone-to-Servers) | With Agent (Web Service Proxy) |
| :--- | :---: | :---: |
| **Wireless Link Crossings** | **6 wireless messages** (3 request + 3 response round trips) | **2 wireless messages** (1 aggregated request + 1 compact response) |
| **Radio Wake-up Cycles** | 3 separate radio power transitions | 1 single radio burst |
| **Vulnerability to Disconnection** | 3 distinct failure points across the wireless link | 1 compact round-trip; downstream queries execute reliably on broadband |
| **Payload Transferred** | High (raw API headers + verbose schemas $\times 3$) | Low (single filtered JSON payload) |

#### ⚡ Behavior During Temporary Disconnection:
* **Without Agent:** If disconnection strikes during query #2, query #1 output is orphaned on the client, query #2 is aborted, and upon reconnect the phone must re-execute all three queries from scratch.
* **With Agent:** The agent completes all 3 lookups on the fixed network. When the client reconnects, the agent delivers the cached result immediately without touching the downstream servers again.

---

### 1.4. Check Understanding Answers

1. **What work is moved off the wireless segment?**  
   *Answer:* Multiple sequential request–response round trips, heavy payload parsing, multi-server data aggregation, downstream error retries, and raw data filtering are transferred to the fixed broadband network.
2. **Why must an agent define repeat behaviour for a transaction?**  
   *Answer:* While read queries are idempotent and safe to repeat, data-changing operations (such as currency trades or account funding) alter authoritative state. If an agent blindly repeats an unconfirmed trade request, the user's funds would be deducted multiple times. The agent must enforce explicit deduplication (e.g., using `X-Idempotency-Key`).
3. **Where does the laboratory architecture place external-data access?**  
   *Answer:* **On the Web Service tier (the Agent).** The mobile app never directly queries the National Bank of Poland (NBP) API; the web service acts as an authoritative agent, fetching, caching, and serving validated rates to the mobile client.

---

## 📱 2. Lab 06 Implementation: Mobile Client & Service Communication

In accordance with Lab 06 requirements, a complete mobile client path has been established in [`client/`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/) connecting over HTTP to the authoritative web service:

### 2.1. Implemented Mobile Client Screens & Features
1. **Representative Read Screen (`Rates Tab`):**
   * Automatically requests `GET /api/rates/latest`.
   * Displays currency rate cards (EUR, USD, GBP, CHF) with buy rate, sell rate, and mid rate.
   * Prominently displays freshness cue: *"Live NBP Rates • Updated [Time] (TTL: 15m)"*.
   * Shows animated loading spinner during fetches.
2. **Representative Write Screen (`Trade Tab`):**
   * User selects operation (`BUY` or `SELL`), currency, and enters an amount.
   * Dynamically calculates total PLN cost based on authoritative rate.
   * Tap on "Confirm Buy" initiates an HTTP `POST` request with `Authorization: Bearer <JWT>` and a client-generated `X-Idempotency-Key` (UUIDv4).
   * **Loading State:** Button disables and renders an inline spinner while the transaction is in flight.
   * **Success State:** Displays an Authoritative Transaction Receipt modal showing the transaction ID, debited amount, credited amount, applied rate, and commit timestamp.
3. **Error State Distinction (Core Requirement):**
   * **Validation Failure (HTTP 400/409/422):** e.g., submitting negative amount or exceeding available PLN balance. Displayed as an **amber alert box** directly inside the trade card with the server's specific message (e.g. *"Insufficient PLN balance. Required: 439.9 PLN, Available: 50.0 PLN"*).
   * **Unavailable Network Access:** e.g., device offline or connection dropped. Displayed as a **red top notification banner** (*"Network Connection Failure: Unable to reach server. Please check your link"*) with a "Retry" button.
4. **Interactive Network Simulator:**
   * Embedded toggle switch allowing the user/instructor to switch network states on the fly between `🟢 Online`, `🟡 Slow 3G (3s Latency)`, and `🔴 Offline`.

---

## 🧪 3. Verification & Test Execution Evidence

The automated test script [`client/test_client_communication.js`](file:///d:/Kyoshi/Dosyalar/VIZJA/5%20net/Network-Issues-in-Mobile/client/test_client_communication.js) tests the full communication pipeline over HTTP:

```
================================================================
📱 Lab 06: Mobile Client & Service Communication Test Suite
================================================================

[Test 1: Mobile Web App Delivery]
  ✅ PASS: Server delivers mobile client HTML on GET /
  ✅ PASS: Content-Type is text/html
  ✅ PASS: Contains mobile UI title

[Test 2: Representative Read Path — Live NBP Rates]
  ✅ PASS: Rates endpoint returns 200 OK
  ✅ PASS: Received foreign currencies list
  ✅ PASS: Response carries server retrieval timestamp
    Rates Freshness Cue: Retrieved at 2026-11-22T15:22:50.352Z

[Test 3: Client Authentication]
  ✅ PASS: Client authentication returns 200 OK
  ✅ PASS: Client receives signed JWT session token

[Test 4: Representative Write Action — Simulated Account Funding]
  ✅ PASS: Funding action confirmed with 200 OK
  ✅ PASS: Account credited with 1,000.00 PLN
  ✅ PASS: Confirmed receipt contains matching client idempotency key

[Test 5: Representative Write Action — Currency Trade (Buy EUR)]
  ✅ PASS: Buy trade confirmed with 200 OK
  ✅ PASS: Foreign currency credited: +100.00 EUR
  ✅ PASS: Base PLN balance debited accurately

[Test 6: Database State Verification]
  ✅ PASS: Database confirms 100.00 EUR in user wallet
  ✅ PASS: Database confirms remaining PLN balance: 1560.1 PLN
  ✅ PASS: Authoritative transaction ledger records BUY action

[Test 7: Error Distinction — Validation Failure]
  ✅ PASS: Server returns 400 Bad Request for validation failure
  ✅ PASS: Error message is clear and interpretable by client
  ✅ PASS: Client correctly classifies response as VALIDATION_ERROR (not network failure)

[Test 8: Error Distinction — Unavailable Network Access]
  ✅ PASS: Socket connection to dead endpoint failed as expected
  ✅ PASS: Client correctly classifies failure as NETWORK_UNAVAILABLE (distinct from validation error)

================================================================
🏁 Lab 06 Client Test Summary: 22 Passed, 0 Failed
================================================================
```

---

## 🚀 4. How to Run and Demonstrate the Mobile Client

1. **Start the Web Service (which also serves the Mobile Client):**
   ```bash
   cd server
   node src/app.js
   ```
2. **Open the Mobile Application in any Web Browser:**
   Navigate to:
   ```
   http://127.0.0.1:3000/
   ```
   or directly on a mobile phone on the same Wi-Fi network:
   ```
   http://<YOUR_LOCAL_IP>:3000/
   ```
3. **Live Demonstration Path:**
   * **Representative Read:** Open the "Rates" tab to see live rates with timestamp.
   * **Representative Write:** Go to "Trade", enter `100 EUR`, and press "Confirm Buy 100 EUR". Watch the button enter the loading state, followed by the confirmed transaction receipt modal.
   * **Validation Error:** Enter `999999 EUR` and press Buy. Observe the amber validation failure box (*"Insufficient PLN balance"*).
   * **Network Disconnection:** Click the `🔴 Offline` button in the top simulator bar, then attempt a trade. Observe the red network banner appear and block the unconfirmed action.
