# Mobile Application (Client) — Mobile Currency Exchange System

## Overview
Mobile Client Tier for the Mobile Currency Exchange System built with **React Native / Expo and TypeScript**.

## Key Responsibilities
1. **User Experience**: Login, Registration, Wallet Balances, Live/Historical Rates, Buy/Sell screens.
2. **Network Observer**: Monitors real-time network connectivity (`NetInfo`) and toggles offline status banners.
3. **Local Cache Engine**: Stores exchange rates locally with freshness cues (timestamp) when network is degraded or offline.
4. **Idempotent HTTP Client**: Configured Axios/Fetch HTTP layer with 5.0-second timeout, exponential backoff retries, and UUIDv4 `X-Idempotency-Key` generation.

## Directory Structure (Planned)
```
client/
├── src/
│   ├── components/      # UI components, Offline Banner, Rate Card
│   ├── screens/         # Auth, Rates, Trade, Wallet, History screens
│   ├── services/        # API client, Network Observer, Local Storage Cache
│   ├── utils/           # Idempotency Key generator, Date formatters
│   └── App.tsx          # Main entry point & Navigation
├── package.json
└── tsconfig.json
```
