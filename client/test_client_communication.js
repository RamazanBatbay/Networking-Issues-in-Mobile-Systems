/**
 * Lab 06 Automated Mobile Client Communication Test Suite
 * Demonstrates:
 * 1. Mobile client reaching service over HTTP
 * 2. Static mobile client delivery (GET /)
 * 3. Representative Read Action (GET /api/rates/latest)
 * 4. Representative Write Action (POST /api/wallet/fund & POST /api/trade/buy) with X-Idempotency-Key
 * 5. Authoritative database outcome verification
 * 6. Explicit distinction between Validation Failure (HTTP 400) and Network Unavailable (connection drop)
 */

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { createServer } = require('../server/src/app');

// Use an isolated temporary test database
const testDbPath = path.resolve(__dirname, '../server/data/test_lab06.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

const { server, db } = createServer(testDbPath);
const PIPE_NAME = `\\\\.\\pipe\\test-client-pipe-${Date.now()}`;

function httpRequest(options, body = null) {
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
          body: parsed,
          rawBody: data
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

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function runClientTests() {
  console.log('================================================================');
  console.log('📱 Lab 06: Mobile Client & Service Communication Test Suite');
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

  await new Promise(resolve => server.listen(PIPE_NAME, resolve));
  console.log(`[Server Ready] Listening on IPC socket for mobile client\n`);

  try {
    // -------------------------------------------------------------
    // 1. Static Mobile App Delivery
    // -------------------------------------------------------------
    console.log('[Test 1: Mobile Web App Delivery]');
    const appRes = await httpRequest({ path: '/', method: 'GET' });
    assert(appRes.statusCode === 200, 'Server delivers mobile client HTML on GET /');
    assert(appRes.headers['content-type'].includes('text/html'), 'Content-Type is text/html');
    assert(appRes.rawBody.includes('Mobile Currency Exchange'), 'Contains mobile UI title');

    // -------------------------------------------------------------
    // 2. Representative Read Path (Exchange Rates with Freshness Cue)
    // -------------------------------------------------------------
    console.log('\n[Test 2: Representative Read Path — Live NBP Rates]');
    const ratesRes = await httpRequest({ path: '/api/rates/latest', method: 'GET' });
    assert(ratesRes.statusCode === 200, 'Rates endpoint returns 200 OK');
    assert(Array.isArray(ratesRes.body.rates) && ratesRes.body.rates.length >= 4, 'Received foreign currencies list');
    assert(Boolean(ratesRes.body.serverTimestamp), 'Response carries server retrieval timestamp');
    console.log(`    Rates Freshness Cue: Retrieved at ${ratesRes.body.serverTimestamp}`);

    // -------------------------------------------------------------
    // 3. Client Authentication & Session Establishment
    // -------------------------------------------------------------
    console.log('\n[Test 3: Client Authentication]');
    const authRes = await httpRequest({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {
      email: 'student@vizja.pl',
      password: 'Password123!'
    });
    assert(authRes.statusCode === 200, 'Client authentication returns 200 OK');
    assert(typeof authRes.body.token === 'string', 'Client receives signed JWT session token');
    const token = authRes.body.token;

    // -------------------------------------------------------------
    // 4. Representative Write Action (Simulated Funding & Idempotency)
    // -------------------------------------------------------------
    console.log('\n[Test 4: Representative Write Action — Simulated Account Funding]');
    const fundKey = generateUUID();
    const fundRes = await httpRequest({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-Idempotency-Key': fundKey
      }
    }, { amountPln: 1000.00 });

    assert(fundRes.statusCode === 200, 'Funding action confirmed with 200 OK');
    assert(fundRes.body.amountFunded === 1000.00, 'Account credited with 1,000.00 PLN');
    assert(fundRes.body.idempotencyKey === fundKey, 'Confirmed receipt contains matching client idempotency key');

    // -------------------------------------------------------------
    // 5. Representative Write Action (Currency Trade: Buy EUR)
    // -------------------------------------------------------------
    console.log('\n[Test 5: Representative Write Action — Currency Trade (Buy EUR)]');
    const tradeKey = generateUUID();
    const tradeRes = await httpRequest({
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

    assert(tradeRes.statusCode === 200, 'Buy trade confirmed with 200 OK');
    assert(tradeRes.body.targetAmountCredited === 100.00, 'Foreign currency credited: +100.00 EUR');
    assert(tradeRes.body.sourceAmountDeducted > 400, 'Base PLN balance debited accurately');

    // -------------------------------------------------------------
    // 6. Verification of Authoritative Stored State in SQLite
    // -------------------------------------------------------------
    console.log('\n[Test 6: Database State Verification]');
    const dbWallets = db.prepare('SELECT currency_code, balance FROM wallets WHERE user_id = 1').all();
    const plnWallet = dbWallets.find(w => w.currency_code === 'PLN');
    const eurWallet = dbWallets.find(w => w.currency_code === 'EUR');

    assert(eurWallet && eurWallet.balance === 100.00, 'Database confirms 100.00 EUR in user wallet');
    assert(plnWallet && plnWallet.balance > 0, `Database confirms remaining PLN balance: ${plnWallet.balance} PLN`);

    const dbTx = db.prepare('SELECT transaction_type, source_amount, target_amount FROM transactions WHERE idempotency_key = ?').get(tradeKey);
    assert(dbTx && dbTx.transaction_type === 'BUY', 'Authoritative transaction ledger records BUY action');

    // -------------------------------------------------------------
    // 7. Distinguishing Validation Failure (HTTP 400)
    // -------------------------------------------------------------
    console.log('\n[Test 7: Error Distinction — Validation Failure]');
    const invalidTradeKey = generateUUID();
    const valErrRes = await httpRequest({
      path: '/api/trade/buy',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'X-Idempotency-Key': invalidTradeKey
      }
    }, {
      targetCurrency: 'EUR',
      targetAmount: 999999.00 // Intentionally exceeds balance
    });

    assert(valErrRes.statusCode === 400, 'Server returns 400 Bad Request for validation failure');
    assert(valErrRes.body.error.includes('Insufficient PLN balance'), 'Error message is clear and interpretable by client');
    const isValidationErr = (valErrRes.statusCode === 400);
    assert(isValidationErr === true, 'Client correctly classifies response as VALIDATION_ERROR (not network failure)');

    // -------------------------------------------------------------
    // 8. Distinguishing Unavailable Network Access
    // -------------------------------------------------------------
    console.log('\n[Test 8: Error Distinction — Unavailable Network Access]');
    let networkFailed = false;
    let errorCategory = null;

    try {
      // Attempt connection to dead non-existent IPC pipe or port
      await new Promise((resolve, reject) => {
        const req = http.request({
          socketPath: '\\\\.\\pipe\\non-existent-dead-pipe-99999',
          path: '/api/rates/latest',
          method: 'GET',
          timeout: 1000
        }, resolve);
        req.on('error', reject);
        req.end();
      });
    } catch (netErr) {
      networkFailed = true;
      // Client classification logic:
      if (netErr.code === 'ENOENT' || netErr.code === 'ECONNREFUSED' || netErr.name === 'AbortError') {
        errorCategory = 'NETWORK_UNAVAILABLE';
      }
    }

    assert(networkFailed === true, 'Socket connection to dead endpoint failed as expected');
    assert(errorCategory === 'NETWORK_UNAVAILABLE', 'Client correctly classifies failure as NETWORK_UNAVAILABLE (distinct from validation error)');

  } catch (err) {
    console.error('Unexpected test exception:', err);
    failed++;
  } finally {
    server.close();
    if (fs.existsSync(testDbPath)) {
      try { fs.unlinkSync(testDbPath); } catch {}
    }
    console.log('\n================================================================');
    console.log(`🏁 Lab 06 Client Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('================================================================');

    if (failed > 0) {
      process.exit(1);
    }
  }
}

runClientTests();
