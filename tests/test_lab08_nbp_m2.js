/**
 * Lab 08 & Milestone M2 Prototype Integration Test Suite
 * Demonstrates and verifies:
 * 1. Live NBP API Integration (Tables A & C current rates + Table A historical rates) via documented mock NBP server
 * 2. Authoritative SQLite persistence of current and historical NBP rates
 * 3. External-Data Failure Handling (503 Service Unavailable when strict, or explicit Cached Fallback warning)
 * 4. Full M2 End-to-End Flow: Auth -> Authenticated Read -> NBP Rates -> DB-Backed Writes (Fund, Buy, Sell) -> History
 * 5. Client UI verification for Historical NBP chart & External-Data Failure banners
 */

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { createServer } = require('../server/src/app');

const testDbPath = path.resolve(__dirname, '../server/data/test_lab08.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

// ============================================================================
// Documented NBP API Mock Server (Test Substitute over IPC)
// Mirrors real https://api.nbp.pl/api/exchangerates JSON schemas
// ============================================================================
let nbpShouldFail = false;
const NBP_MOCK_PIPE = `\\\\.\\pipe\\mock-nbp-api-${Date.now()}`;

const mockNbpServer = http.createServer((req, res) => {
  if (nbpShouldFail) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ message: 'NBP Upstream Service Temporarily Unavailable' }));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');

  if (req.url.startsWith('/tables/A')) {
    res.end(JSON.stringify([
      {
        table: 'A',
        no: '238/A/NBP/2026',
        effectiveDate: '2026-12-09',
        rates: [
          { currency: 'euro', code: 'EUR', mid: 4.2850 },
          { currency: 'dolar amerykański', code: 'USD', mid: 3.9500 },
          { currency: 'funt szterling', code: 'GBP', mid: 5.0800 },
          { currency: 'frank szwajcarski', code: 'CHF', mid: 4.5500 }
        ]
      }
    ]));
    return;
  }

  if (req.url.startsWith('/tables/C')) {
    res.end(JSON.stringify([
      {
        table: 'C',
        no: '238/C/NBP/2026',
        effectiveDate: '2026-12-09',
        rates: [
          { currency: 'euro', code: 'EUR', bid: 4.2420, ask: 4.3280 },
          { currency: 'dolar amerykański', code: 'USD', bid: 3.9100, ask: 3.9900 },
          { currency: 'funt szterling', code: 'GBP', bid: 5.0300, ask: 5.1300 },
          { currency: 'frank szwajcarski', code: 'CHF', bid: 4.5050, ask: 4.5950 }
        ]
      }
    ]));
    return;
  }

  const histMatch = req.url.match(/^\/rates\/A\/([A-Z]{3})\/last\/(\d+)/);
  if (histMatch) {
    const code = histMatch[1];
    const count = parseInt(histMatch[2], 10);
    const base = code === 'EUR' ? 4.2850 : code === 'USD' ? 3.9500 : 5.0;
    const points = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      points.push({
        no: `${230 - i}/A/NBP/2026`,
        effectiveDate: d,
        mid: parseFloat((base + Math.sin(i) * 0.02).toFixed(4))
      });
    }
    res.end(JSON.stringify({ table: 'A', currency: code, code, rates: points }));
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Unknown NBP mock endpoint' }));
});

// Custom fetch adapter targeting the local mock NBP IPC pipe
function mockNbpFetch(url, fetchOpts = {}) {
  const parsed = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({
      socketPath: NBP_MOCK_PIPE,
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      headers: fetchOpts.headers || {}
    }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          statusText: res.statusMessage || '',
          json: async () => JSON.parse(data)
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

const { server, db } = createServer(testDbPath, {
  rateServiceOptions: {
    nbpBaseUrl: 'http://mock-nbp.local',
    fetchImpl: mockNbpFetch,
    cacheTtlMs: 60000
  }
});

const APP_PIPE = `\\\\.\\pipe\\test-lab08-app-${Date.now()}`;

function appRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: APP_PIPE, ...options }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          parsed = data;
        }
        resolve({ statusCode: res.statusCode, headers: res.headers, body: parsed, rawBody: data });
      });
    });
    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runLab08Tests() {
  console.log('================================================================');
  console.log('🌐 Lab 08 & Milestone M2: NBP External Data & Prototype Tests');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  await new Promise(resolve => mockNbpServer.listen(NBP_MOCK_PIPE, resolve));
  await new Promise(resolve => server.listen(APP_PIPE, resolve));
  console.log('[Servers Ready] Mock NBP API + Backend Service running\n');

  try {
    // -----------------------------------------------------------------
    // Group 1: Live NBP Current Rates Integration (Tables A & C)
    // -----------------------------------------------------------------
    console.log('[Group 1: Live NBP API Current Rates (Tables A & C)]');
    const liveRates = await appRequest({ path: '/api/rates/latest?refresh=1', method: 'GET' });
    assert(liveRates.statusCode === 200, 'GET /api/rates/latest returns 200 OK');
    assert(liveRates.body.externalSourceStatus === 'LIVE_NBP', 'Reports externalSourceStatus = LIVE_NBP');
    assert(liveRates.body.isCachedFallback === false, 'Indicates live external data (not fallback)');
    assert(liveRates.body.effectiveDate === '2026-12-09', 'Includes NBP effectiveDate 2026-12-09');
    const eurRate = liveRates.body.rates.find(r => r.code === 'EUR');
    assert(eurRate && eurRate.midRate === 4.285 && eurRate.buyRate === 4.242 && eurRate.sellRate === 4.328,
      'Accurately combines Table A midRate (4.285) with Table C bid/ask (4.242 / 4.328)');

    // Verify SQLite cache updated to NBP_LIVE_API
    const dbRate = db.prepare('SELECT source, mid_rate, effective_date FROM rates_cache WHERE currency_code = ?').get('EUR');
    assert(dbRate && dbRate.source === 'NBP_LIVE_API' && dbRate.mid_rate === 4.285,
      'Persists fetched NBP live rate into SQLite rates_cache');

    // -----------------------------------------------------------------
    // Group 2: Live NBP Historical Rates Integration (Table A Series)
    // -----------------------------------------------------------------
    console.log('\n[Group 2: Live NBP API Historical Rates]');
    const histRates = await appRequest({ path: '/api/rates/history?currency=EUR&days=7', method: 'GET' });
    assert(histRates.statusCode === 200, 'GET /api/rates/history?currency=EUR&days=7 returns 200 OK');
    assert(histRates.body.externalSourceStatus === 'LIVE_NBP', 'Historical series reports LIVE_NBP status');
    assert(Array.isArray(histRates.body.points) && histRates.body.points.length === 7, 'Returns 7 chronological data points');

    const badCurrHist = await appRequest({ path: '/api/rates/history?currency=XYZ&days=7', method: 'GET' });
    assert(badCurrHist.statusCode === 400, 'Rejects unsupported currency on history endpoint with 400');

    // -----------------------------------------------------------------
    // Group 3: External-Data Failure Handling (Strict 503 & Cached Fallback)
    // -----------------------------------------------------------------
    console.log('\n[Group 3: External NBP API Failure & Fallback Behaviour]');
    nbpShouldFail = true;

    const strictErrRes = await appRequest({ path: '/api/rates/latest?refresh=1&strictExternal=1', method: 'GET' });
    assert(strictErrRes.statusCode === 503, 'Strict external refresh returns 503 Service Unavailable when NBP is down');
    assert(strictErrRes.body.externalSourceStatus === 'NBP_UNAVAILABLE', 'Error payload reports externalSourceStatus = NBP_UNAVAILABLE');

    const strictHistErr = await appRequest({ path: '/api/rates/history?currency=EUR&days=7&strictExternal=1', method: 'GET' });
    assert(strictHistErr.statusCode === 503, 'Strict historical request returns 503 when NBP is down');

    const fallbackRes = await appRequest({ path: '/api/rates/latest?refresh=1', method: 'GET' });
    assert(fallbackRes.statusCode === 200, 'Non-strict refresh returns 200 OK using cached SQLite fallback');
    assert(fallbackRes.body.isCachedFallback === true, 'Response explicitly flags isCachedFallback = true');
    assert(fallbackRes.body.externalSourceStatus === 'NBP_UNAVAILABLE_CACHED_FALLBACK', 'Reports NBP_UNAVAILABLE_CACHED_FALLBACK');
    assert(Boolean(fallbackRes.body.externalError), 'Includes explicit upstream failure reason');

    nbpShouldFail = false;

    // -----------------------------------------------------------------
    // Group 4: Full M2 Prototype Flow (Auth + Read + DB-Backed Write)
    // -----------------------------------------------------------------
    console.log('\n[Group 4: Full M2 End-to-End Prototype Flow]');
    const email = `m2_user_${Date.now()}@vizja.pl`;
    const regRes = await appRequest({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email, password: 'M2Password123!', fullName: 'M2 Reviewer' });
    assert(regRes.statusCode === 201, 'M2 Prototype: Registration succeeds (201)');

    const loginRes = await appRequest({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email, password: 'M2Password123!' });
    assert(loginRes.statusCode === 200 && Boolean(loginRes.body.token), 'M2 Prototype: Login issues JWT');
    const token = loginRes.body.token;

    // Authenticated Read
    const balRead = await appRequest({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    assert(balRead.statusCode === 200 && balRead.body.portfolioTotalPln === 0, 'M2 Prototype: Authenticated read returns 0.00 PLN');

    // DB-backed Write: Fund PLN -> Buy 100 EUR -> Sell 25 EUR
    const fundRes = await appRequest({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `m2-fund-${Date.now()}` }
    }, { amountPln: 1000 });
    assert(fundRes.statusCode === 200 && fundRes.body.newBalance === 1000, 'M2 Prototype: Simulated funding writes 1,000 PLN to DB');

    const buyRes = await appRequest({
      path: '/api/trade/buy',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `m2-buy-${Date.now()}` }
    }, { targetCurrency: 'EUR', targetAmount: 100 });
    assert(buyRes.statusCode === 200 && buyRes.body.appliedRate === 4.328 && buyRes.body.newBalances.EUR === 100,
      'M2 Prototype: Buy 100 EUR uses live NBP sell rate (4.328) and updates DB');

    const sellRes = await appRequest({
      path: '/api/trade/sell',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `m2-sell-${Date.now()}` }
    }, { sourceCurrency: 'EUR', sourceAmount: 25 });
    assert(sellRes.statusCode === 200 && sellRes.body.appliedRate === 4.242 && sellRes.body.newBalances.EUR === 75,
      'M2 Prototype: Sell 25 EUR uses live NBP buy rate (4.242) and updates DB to 75 EUR');

    const histLedger = await appRequest({
      path: '/api/transactions/history',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    assert(histLedger.statusCode === 200 && histLedger.body.totalCount === 3,
      'M2 Prototype: Authenticated history returns all 3 DB-backed transactions (FUND, BUY, SELL)');

    // -----------------------------------------------------------------
    // Group 5: Client UI External Data & History Verification
    // -----------------------------------------------------------------
    console.log('\n[Group 5: Client UI Historical Chart & External Failure Cues]');
    const htmlRes = await appRequest({ path: '/', method: 'GET' });
    const jsRes = await appRequest({ path: '/app.js', method: 'GET' });
    assert(htmlRes.rawBody.includes('nbpFailureBanner') && htmlRes.rawBody.includes('historyChartContainer'),
      'Client HTML includes External NBP Failure Banner & Historical Chart container');
    assert(jsRes.rawBody.includes('loadRateHistory') && jsRes.rawBody.includes('External NBP API Failure'),
      'Client JS implements historical trend loading and 503 external-data failure UI');

  } catch (err) {
    console.error('Unexpected Lab 08 test error:', err);
    failed++;
  } finally {
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => mockNbpServer.close(resolve));
    try { db.close(); } catch {}
    if (fs.existsSync(testDbPath)) {
      try { fs.unlinkSync(testDbPath); } catch {}
    }
    console.log('\n================================================================');
    console.log(`🏁 Lab 08 & M2 Prototype Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('================================================================');
    if (failed > 0) process.exit(1);
  }
}

runLab08Tests();
