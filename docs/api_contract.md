# Mobile Currency Exchange System — REST API Specification (Contract)

**Protocol:** HTTP/1.1 over TLS (HTTPS)  
**Data Format:** JSON (`application/json; charset=utf-8`)  
**Base URL:** `/api`  
**Authentication Scheme:** HTTP Bearer Authentication (RFC 6750) via JSON Web Tokens (JWT)  
**Duplicate Protection:** IETF Draft `X-Idempotency-Key` Header (UUIDv4)  

---

## 📋 Global HTTP Headers

| Header | Required For | Data Type | Description |
| :--- | :--- | :--- | :--- |
| `Content-Type` | All `POST`/`PUT` | String | Must be `application/json`. |
| `Authorization` | Protected endpoints | String | Format: `Bearer <token>`. |
| `X-Idempotency-Key`| All data-changing `POST` | String (UUIDv4) | Unique per transaction attempt to prevent duplicate execution across network re-transmissions. |
| `X-Client-Timestamp`| All requests | String (ISO 8601)| Device local time for clock drift and latency audit. |

---

## 🔒 1. Authentication Endpoints

### 1.1. Register Account
`POST /api/auth/register`

- **Description:** Registers a new user and automatically initializes an empty base currency wallet (`0.00 PLN`).
- **Idempotency:** Safe / Idempotent on email uniqueness.

#### Request Body:
```json
{
  "email": "student@vizja.pl",
  "password": "Password123!",
  "fullName": "Student User"
}
```

#### Responses:
- **`201 Created`**: User registered successfully.
  ```json
  {
    "userId": 1,
    "email": "student@vizja.pl",
    "fullName": "Student User",
    "createdAt": "2026-11-01T13:00:00.000Z"
  }
  ```
- **`400 Bad Request`**: Validation error (e.g., password < 8 characters, invalid email format).
- **`409 Conflict`**: Email already registered.

---

### 1.2. User Login
`POST /api/auth/login`

- **Description:** Verifies credentials and returns a signed JWT session token valid for 24 hours.

#### Request Body:
```json
{
  "email": "student@vizja.pl",
  "password": "Password123!"
}
```

#### Responses:
- **`200 OK`**: Login successful.
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": 86400,
    "user": {
      "id": 1,
      "email": "student@vizja.pl",
      "fullName": "Student User"
    }
  }
  ```
- **`401 Unauthorized`**: Invalid credentials.

---

### 1.3. Get Authenticated Caller Profile
`GET /api/auth/me`

- **Authentication:** Required (`Bearer <token>`).
- **Description:** Identifies the caller strictly from the verified JWT and returns their authoritative user profile.

#### Responses:
- **`200 OK`**:
  ```json
  {
    "id": 1,
    "email": "student@vizja.pl",
    "fullName": "Student User",
    "createdAt": "2026-11-01 13:00:00"
  }
  ```
- **`401 Unauthorized`**: Missing, invalid, or expired JWT token.
- **`403 Forbidden`**: Caller attempted to supply a mismatched `userId` parameter.

---

## 💱 2. Exchange Rates Endpoints (NBP Proxy)

### 2.1. Get Latest Rates
`GET /api/rates/latest`

- **Description:** Returns the latest foreign exchange rates for EUR, USD, GBP, CHF against PLN retrieved from the National Bank of Poland (NBP API Tables A and C).
- **Query Parameters:**
  - `refresh=1` (optional): Bypasses server TTL cache to query live NBP API.
  - `simulateFailure=1` (optional): Simulates upstream NBP API outage for failure testing.
  - `strictExternal=1` (optional): Returns `503 Service Unavailable` instead of cached fallback when NBP is unreachable.
- **Caching Policy:** Server caches NBP response with a 1-hour TTL. Mobile client caches with a 15-minute TTL.

#### Responses:
- **`200 OK`**:
  ```json
  {
    "source": "National Bank of Poland (NBP API Tables A & C)",
    "externalSourceStatus": "LIVE_NBP",
    "isCachedFallback": false,
    "externalError": null,
    "effectiveDate": "2026-12-09",
    "serverTimestamp": "2026-12-09T19:00:00.000Z",
    "ratesPublishedAt": "2026-12-09T19:00:00.000Z",
    "ratesCount": 4,
    "rates": [
      {
        "currency": "Euro",
        "code": "EUR",
        "buyRate": 4.2420,
        "sellRate": 4.3280,
        "midRate": 4.2850,
        "effectiveDate": "2026-12-09"
      }
    ]
  }
  ```
- **`503 Service Unavailable`**: Returned when NBP API is unreachable and `strictExternal=1` (or no cache exists), with `{ "error": "...", "code": "EXTERNAL_DATA_UNAVAILABLE", "externalSourceStatus": "NBP_UNAVAILABLE" }`.

---

### 2.2. Get Historical Rates
`GET /api/rates/history`

- **Query Parameters:**
  - `currency` (required): ISO code (`EUR`, `USD`, `GBP`, `CHF`).
  - `days` (optional, default `30`, max `90`): Integer number of NBP publications.
  - `simulateFailure=1`, `strictExternal=1` (optional): Failure simulation flags.

#### Responses:
- **`200 OK`**:
  ```json
  {
    "currency": "EUR",
    "currencyName": "Euro",
    "source": "National Bank of Poland (NBP API Table A History)",
    "externalSourceStatus": "LIVE_NBP",
    "isCachedFallback": false,
    "startDate": "2026-11-25",
    "endDate": "2026-12-09",
    "serverTimestamp": "2026-12-09T19:00:00.000Z",
    "points": [
      { "date": "2026-11-25", "rate": 4.2980 },
      { "date": "2026-12-09", "rate": 4.2850 }
    ]
  }
  ```
- **`400 Bad Request`**: Unsupported currency code.
- **`503 Service Unavailable`**: Upstream NBP historical endpoint unreachable under strict mode or empty cache.

---

## 💰 3. Virtual Wallet Endpoints

### 3.1. Get Wallet Balances
`GET /api/wallet/balances`

- **Authentication:** Required (`Bearer <token>`).
- **Description:** Returns the authenticated user's current authoritative balances across all currencies and computes the total portfolio value in PLN.

#### Responses:
- **`200 OK`**:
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
    "lastSyncedAt": "2026-11-01T13:20:00.000Z"
  }
  ```

---

### 3.2. Simulated Account Funding
`POST /api/wallet/fund`

- **Authentication:** Required (`Bearer <token>`).
- **Headers:** `X-Idempotency-Key: <UUIDv4>` (Mandatory).
- **Description:** Adds virtual simulated PLN to the user's account.

#### Request Body:
```json
{
  "amountPln": 2500.00
}
```

#### Responses:
- **`200 OK`**:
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
- **`400 Bad Request`**: `{"error": "Funding amount must be greater than zero."}`
- **`428 Precondition Required`**: Missing `X-Idempotency-Key` header.

---

## 🔄 4. Currency Trading Endpoints

### 4.1. Buy Foreign Currency
`POST /api/trade/buy`

- **Authentication:** Required (`Bearer <token>`).
- **Headers:** `X-Idempotency-Key: <UUIDv4>` (Mandatory).
- **Description:** Deducts PLN and credits target foreign currency at current authoritative NBP sell rate.

#### Request Body:
```json
{
  "targetCurrency": "EUR",
  "targetAmount": 100.00,
  "expectedVersion": 2
}
```
*(Note: `expectedVersion` is optional; when provided, the server breaks the trade with `409 STALE_WALLET_VERSION` if the authoritative wallet version changed concurrently.)*

#### Responses:
- **`200 OK`**:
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
    "versions": {
      "PLN": 3,
      "EUR": 2
    },
    "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "executedAt": "2026-11-01T13:25:00.000Z"
  }
  ```
- **`400 Bad Request`**: `{"error": "Insufficient PLN balance for this transaction."}`
- **`401 Unauthorized`**: Missing, tampered, or expired JWT Bearer token.
- **`403 Forbidden`**: Attempted cross-user `userId` spoofing or replaying another user's `X-Idempotency-Key`.
- **`409 Conflict`**: `STALE_WALLET_VERSION` (optimistic version mismatch) or `Idempotency key was previously used with a different request payload.`
- **`428 Precondition Required`**: Missing `X-Idempotency-Key` header.

---

### 4.2. Sell Foreign Currency
`POST /api/trade/sell`

- **Authentication:** Required (`Bearer <token>`).
- **Headers:** `X-Idempotency-Key: <UUIDv4>` (Mandatory).
- **Description:** Deducts foreign currency and credits PLN at current authoritative NBP buy rate.

#### Request Body:
```json
{
  "sourceCurrency": "EUR",
  "sourceAmount": 50.00
}
```

#### Responses:
- **`200 OK`**: Returns trade confirmation receipt and updated balances.
- **`400 Bad Request`**: `{"error": "Insufficient EUR balance to sell."}`

---

## 📜 5. Transaction Audit Ledger

### 5.1. List Transactions
`GET /api/transactions/history`

- **Authentication:** Required (`Bearer <token>`).
- **Query Parameters:** `page` (default 1), `limit` (default 20).

#### Responses:
- **`200 OK`**:
  ```json
  {
    "totalCount": 2,
    "page": 1,
    "transactions": [
      {
        "id": 102,
        "type": "BUY",
        "sourceCurrency": "PLN",
        "sourceAmount": 435.55,
        "targetCurrency": "EUR",
        "targetAmount": 100.00,
        "exchangeRate": 4.3555,
        "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        "executedAt": "2026-11-01T13:25:00.000Z"
      },
      {
        "id": 101,
        "type": "FUND",
        "sourceCurrency": "PLN",
        "sourceAmount": 2500.00,
        "targetCurrency": "PLN",
        "targetAmount": 2500.00,
        "exchangeRate": 1.0000,
        "idempotencyKey": "e8a93cf2-11c2-48df-9b24-91fc4d221801",
        "executedAt": "2026-11-01T13:20:00.000Z"
      }
    ]
  }
  ```

