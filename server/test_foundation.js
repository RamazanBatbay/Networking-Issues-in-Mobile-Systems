/**
 * Lab 05 Automated Verification Test Suite
 * Tests and proves:
 * 1. Service & SQLite database integration
 * 2. Complete Read Path (Exchange Rates with Freshness Cue)
 * 3. Complete Write Path (Simulated Account Funding & Multi-Currency Trade)
 * 4. Input validation and client error handling (400, 428)
 * 5. Stable Operation Identity & Idempotency Duplicate Protection
 */
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { createServer } = require('./src/app');

// Use an isolated in-memory or temporary test database
const testDbPath = path.resolve(__dirname, './data/test_exchange.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

const { server, db } = createServer(testDbPath);
const PIPE_NAME = `\\\\.\\pipe\\test-currency-${Date.now()}`;

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const fullOptions = {
      socketPath: PIPE_NAME,
      ...options
    };

    const req = http.request(fullOptions, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          parsed = data;
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: parsed
        });
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('========================================================');
  console.log('🧪 Starting Lab 05 Foundation Integration Tests...');
  console.log('========================================================\n');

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

  await new Promise(resolve => server.listen(PIPE_NAME, resolve));
  console.log(`[Test Server] Listening on Named Pipe: ${PIPE_NAME}\n`);

  try {
    // -------------------------------------------------------------
    // Test 1: Service Health
    // -------------------------------------------------------------
    console.log('[Group 1: Service Health]');
    const health = await request({
      path: '/health',
      method: 'GET'
    });
    assert(health.statusCode === 200, 'Health endpoint responds with 200 OK');
    assert(health.body.status === 'HEALTHY', 'Status is HEALTHY');

    // -------------------------------------------------------------
    // Test 2: Complete Read Path (Latest Exchange Rates with Freshness Cue)
    // -------------------------------------------------------------
    console.log('\n[Group 2: Complete Read Path — Exchange Rates]');
    const ratesRes = await request({
      path: '/api/rates/latest',
      method: 'GET'
    });
    assert(ratesRes.statusCode === 200, 'Rates endpoint returns 200 OK');
    assert(
      ratesRes.headers['cache-control'].includes('max-age=900') || ratesRes.headers['cache-control'].includes('no-cache'),
      'Includes explicit Cache-Control header (max-age=900 live or no-cache fallback)'
    );
    assert(Array.isArray(ratesRes.body.rates) && ratesRes.body.rates.length >= 4, 'Returns supported currencies (EUR, USD, GBP, CHF)');
    assert(ratesRes.body.rates[0].midRate > 0, 'Rates contain positive numerical exchange values');
    console.log(`    Sample rate: 1 ${ratesRes.body.rates[0].code} = ${ratesRes.body.rates[0].midRate} PLN`);

    // -------------------------------------------------------------
    // Test 3: User Registration & Authentication Path
    // -------------------------------------------------------------
    console.log('\n[Group 3: Authentication & Identity]');
    const userEmail = `lab05_${Date.now()}@vizja.pl`;
    const regRes = await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {
      email: userEmail,
      password: 'StrongPassword123!',
      fullName: 'Lab05 Student'
    });
    assert(regRes.statusCode === 201, 'User registration returns 201 Created');
    assert(regRes.body.userId > 0, 'New user assigned auto-increment primary key ID');

    // Login to obtain JWT
    const loginRes = await request({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {
      email: userEmail,
      password: 'StrongPassword123!'
    });
    assert(loginRes.statusCode === 200, 'Login returns 200 OK');
    assert(typeof loginRes.body.token === 'string', 'Received signed JWT token');
    const token = loginRes.body.token;

    // -------------------------------------------------------------
    // Test 4: Input Validation & Boundary Enforcement
    // -------------------------------------------------------------
    console.log('\n[Group 4: Service Boundary Validation]');
    // 4.1 Missing Idempotency Key on Write Path
    const noKeyRes = await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    }, { amountPln: 100 });
    assert(noKeyRes.statusCode === 428, 'Data-changing request without X-Idempotency-Key rejected with 428 Precondition Required');

    // 4.2 Negative Amount
    const negRes = await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-Idempotency-Key': 'key-neg-test'
      }
    }, { amountPln: -50 });
    assert(negRes.statusCode === 400, 'Negative funding rejected with 400 Bad Request');
    assert(negRes.body.error.includes('positive number'), 'Returns actionable validation message');

    // -------------------------------------------------------------
    // Test 5: Complete Write Path (Simulated Funding with Idempotency)
    // -------------------------------------------------------------
    console.log('\n[Group 5: Complete Write Path — Simulated Funding]');
    const idempotencyKey1 = `key-fund-${Date.now()}`;
    const fundRes = await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-Idempotency-Key': idempotencyKey1
      }
    }, { amountPln: 1500.00 });

    assert(fundRes.statusCode === 200, 'Funding request returns 200 OK');
    assert(fundRes.body.newBalance === 1500.00, 'PLN balance authoritatively updated to 1,500.00 PLN');
    assert(fundRes.body.simulated === true, 'Response explicitly flags funding as simulated');

    // -------------------------------------------------------------
    // Test 6: Duplicate Request Protection (Idempotency Replay)
    // -------------------------------------------------------------
    console.log('\n[Group 6: Idempotency Protection]');
    const retryRes = await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-Idempotency-Key': idempotencyKey1 // SAME KEY!
      }
    }, { amountPln: 1500.00 });

    assert(retryRes.statusCode === 200, 'Retried request returns 200 OK');
    assert(retryRes.headers['x-idempotency-replay'] === 'true', 'Header indicates cached authoritative replay');
    assert(retryRes.body.transactionId === fundRes.body.transactionId, 'Replays identical transaction receipt ID');

    // Verify balance was NOT doubled
    const balancesCheck = await request({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const plnWallet = balancesCheck.body.wallets.find(w => w.currency === 'PLN');
    assert(plnWallet.balance === 1500.00, 'Authoritative balance remains 1,500.00 PLN (Zero duplicate credit!)');

    // -------------------------------------------------------------
    // Test 7: Multi-Currency Trade Write Path (Buy EUR with PLN)
    // -------------------------------------------------------------
    console.log('\n[Group 7: Complete Trade Write Path — Buy Currency]');
    const tradeKey = `key-trade-${Date.now()}`;
    const buyRes = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-Idempotency-Key': tradeKey
      }
    }, {
      targetCurrency: 'EUR',
      targetAmount: 100.00
    });

    assert(buyRes.statusCode === 200, 'Buy trade execution returns 200 OK');
    assert(buyRes.body.targetAmountCredited === 100.00, 'Credited exactly 100 EUR');
    assert(buyRes.body.sourceAmountDeducted > 400, 'Deducted appropriate PLN equivalent');
    assert(buyRes.body.newBalances.EUR === 100.00, 'New EUR balance is 100.00');

    console.log(`    Trade details: Paid ${buyRes.body.sourceAmountDeducted} PLN for 100 EUR at rate ${buyRes.body.appliedRate}`);
    console.log(`    Updated Balances: PLN: ${buyRes.body.newBalances.PLN}, EUR: ${buyRes.body.newBalances.EUR}`);

  } catch (err) {
    console.error('Unexpected test error:', err);
    failed++;
  } finally {
    server.close();
    console.log('\n========================================================');
    console.log(`🏁 Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('========================================================');

    if (failed > 0) {
      process.exit(1);
    }
  }
}

runTests();
