/**
 * Server Configuration Module
 * Loads environment variables and provides sensible defaults for development.
 */
const path = require('node:path');

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '127.0.0.1',
  env: process.env.NODE_ENV || 'development',

  // Authentication & Secrets
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_key_currency_exchange_2026_do_not_use_in_prod',
  jwtExpiresInSeconds: parseInt(process.env.JWT_EXPIRES_IN_SECONDS || '86400', 10), // 24 hours

  // Database Path
  dbPath: process.env.DATABASE_PATH 
    ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
    : path.resolve(__dirname, '../data/exchange.db'),

  // External NBP API
  nbpBaseUrl: process.env.NBP_API_BASE_URL || 'https://api.nbp.pl/api/exchangerates',
  nbpCacheTtlMs: parseInt(process.env.NBP_CACHE_TTL_MS || '3600000', 10), // 1 hour
  nbpTimeoutMs: parseInt(process.env.NBP_TIMEOUT_MS || '4000', 10), // 4 seconds

  // Network Resilience Policies
  requestTimeoutMs: parseInt(process.env.REQUEST_TIMEOUT_MS || '5000', 10), // 5 seconds
  idempotencyTtlMs: parseInt(process.env.IDEMPOTENCY_TTL_MS || '86400000', 10), // 24 hours

  // Supported Currencies
  baseCurrency: 'PLN',
  supportedCurrencies: ['PLN', 'EUR', 'USD', 'GBP', 'CHF']
};

module.exports = config;

