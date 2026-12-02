/**
 * Lab 07 Automated Verification Test Suite: Registration, Login & Authorisation
 * Demonstrates and verifies:
 * 1. User registration, validation, and duplicate prevention (201, 400, 409)
 * 2. Login and HS256 JWT issuance + invalid credential rejection (200, 401)
 * 3. Valid caller-scoped access to profile, wallets, funding, trades, and history
 * 4. Rejected unauthorised requests at the service boundary (independently of UI controls):
 *    - Missing/malformed Bearer token (401)
 *    - Tampered or expired JWT token (401)
 *    - Deleted/non-existent user token (401)
 *    - Cross-user IDOR attempts via URL, query, or body userId (403)
 *    - Cross-user X-Idempotency-Key replay probe (403)
 * 5. Client UI signed-in offline guard & authentication flow presence
 */

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { createServer } = require('../server/src/app');
const { signJwt } = require('../server/src/utils/crypto');

const testDbPath = path.resolve(__dirname, '../server/data/test_lab07.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

const { server, db } = createServer(testDbPath);
const PIPE_NAME = `\\\\.\\pipe\\test-lab07-auth-${Date.now()}`;

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: PIPE_NAME, ...options }, res => {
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

async function runAuthTests() {
  console.log('================================================================');
  console.log('🔐 Lab 07: Registration, Login & Authorisation Test Suite');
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
  console.log('[Server Ready] Listening on IPC socket for Lab 07 auth tests\n');

  try {
    // -----------------------------------------------------------------
    // Group 1: Registration & Login Validation
    // -----------------------------------------------------------------
    console.log('[Group 1: Registration & Credential Validation]');
    const badReg = await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: 'bad-email', password: '123', fullName: '' });
    assert(badReg.statusCode === 400, 'Rejects invalid email/short password on register (400 Bad Request)');

    const emailA = `alice_${Date.now()}@vizja.pl`;
    const regA = await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: emailA, password: 'AlicePassword123!', fullName: 'Alice Nowak' });
    assert(regA.statusCode === 201, 'Registers User A (Alice) with 201 Created');

    const dupRegA = await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: emailA, password: 'AlicePassword123!', fullName: 'Alice Duplicate' });
    assert(dupRegA.statusCode === 409, 'Rejects duplicate email registration (409 Conflict)');

    const emailB = `bob_${Date.now()}@vizja.pl`;
    const regB = await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: emailB, password: 'BobPassword123!', fullName: 'Bob Kowalski' });
    assert(regB.statusCode === 201, 'Registers User B (Bob) with 201 Created');

    const badLogin = await request({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: emailA, password: 'WrongPassword!' });
    assert(badLogin.statusCode === 401, 'Rejects wrong password on login (401 Unauthorized)');

    const loginA = await request({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: emailA, password: 'AlicePassword123!' });
    const loginB = await request({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: emailB, password: 'BobPassword123!' });
    assert(loginA.statusCode === 200 && Boolean(loginA.body.token), 'User A logs in and receives JWT');
    assert(loginB.statusCode === 200 && Boolean(loginB.body.token), 'User B logs in and receives JWT');

    const tokenA = loginA.body.token;
    const tokenB = loginB.body.token;
    const userAId = loginA.body.user.id;
    const userBId = loginB.body.user.id;

    // -----------------------------------------------------------------
    // Group 2: Valid Caller-Scoped Access Paths
    // -----------------------------------------------------------------
    console.log('\n[Group 2: Valid Authorised Access Paths (Record Isolation)]');
    const meA = await request({
      path: '/api/auth/me',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    assert(meA.statusCode === 200 && meA.body.email === emailA, 'GET /api/auth/me identifies User A from JWT');

    const aliceFundKey = `alice-fund-${Date.now()}`;
    const fundA = await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenA}`,
        'X-Idempotency-Key': aliceFundKey
      }
    }, { amountPln: 2000 });
    assert(fundA.statusCode === 200 && fundA.body.newBalance === 2000, 'Alice funds her own wallet to 2,000 PLN');

    const aliceTradeKey = `alice-buy-${Date.now()}`;
    const buyA = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenA}`,
        'X-Idempotency-Key': aliceTradeKey
      }
    }, { targetCurrency: 'EUR', targetAmount: 50 });
    assert(buyA.statusCode === 200 && buyA.body.newBalances.EUR === 50, 'Alice buys 50 EUR in her own wallet');

    // Check Bob's wallet & history remain strictly isolated (0.00 PLN, 0 transactions)
    const balB = await request({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tokenB}` }
    });
    const bobPln = balB.body.wallets.find(w => w.currency === 'PLN').balance;
    assert(balB.statusCode === 200 && balB.body.userId === userBId && bobPln === 0, 'Bob sees only his own wallet (0.00 PLN)');

    const histA = await request({
      path: '/api/transactions/history',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    const histB = await request({
      path: '/api/transactions/history',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tokenB}` }
    });
    assert(histA.statusCode === 200 && histA.body.totalCount === 2, 'Alice sees her 2 transactions (FUND + BUY)');
    assert(histB.statusCode === 200 && histB.body.totalCount === 0, 'Bob sees 0 transactions (cannot see Alice\'s ledger)');

    // -----------------------------------------------------------------
    // Group 3: Rejected Unauthorised Requests (Independent of UI Controls)
    // -----------------------------------------------------------------
    console.log('\n[Group 3: Rejected Unauthorised Requests at Service Boundary]');
    const protectedEndpoints = [
      { method: 'GET', path: '/api/auth/me' },
      { method: 'GET', path: '/api/wallet/balances' },
      { method: 'GET', path: '/api/transactions/history' },
      { method: 'POST', path: '/api/wallet/fund', body: { amountPln: 500 } },
      { method: 'POST', path: '/api/trade/buy', body: { targetCurrency: 'EUR', targetAmount: 10 } },
      { method: 'POST', path: '/api/trade/sell', body: { sourceCurrency: 'EUR', sourceAmount: 10 } }
    ];

    for (const ep of protectedEndpoints) {
      const unauthRes = await request({
        path: ep.path,
        method: ep.method,
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': 'bypass-test' }
      }, ep.body || null);
      assert(unauthRes.statusCode === 401, `Unauthenticated ${ep.method} ${ep.path} rejected with 401`);
    }

    // Tampered token signature
    const tamperedToken = `${tokenA.slice(0, -4)}zzzz`;
    const tamperedRes = await request({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tamperedToken}` }
    });
    assert(tamperedRes.statusCode === 401, 'Tampered JWT signature rejected with 401 Unauthorized');

    // Expired JWT token
    const expiredToken = signJwt({ id: userAId, email: emailA }, undefined, -60);
    const expiredRes = await request({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${expiredToken}` }
    });
    assert(expiredRes.statusCode === 401 && expiredRes.body.error.includes('expired'), 'Expired JWT rejected with 401 Unauthorized');

    // Token referencing non-existent user ID
    const ghostToken = signJwt({ id: 999999, email: 'ghost@vizja.pl' });
    const ghostRes = await request({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${ghostToken}` }
    });
    assert(ghostRes.statusCode === 401, 'JWT for non-existent user rejected with 401 Unauthorized');

    // Cross-user IDOR attempts (Bob tries to read or mutate Alice's records)
    const idorQuery = await request({
      path: `/api/wallet/balances?userId=${userAId}`,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tokenB}` }
    });
    assert(idorQuery.statusCode === 403, 'Cross-user query ?userId=Alice by Bob rejected with 403 Forbidden');

    const idorPath = await request({
      path: `/api/users/${userAId}/wallets`,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${tokenB}` }
    });
    assert(idorPath.statusCode === 403, 'Cross-user path /api/users/Alice/wallets by Bob rejected with 403 Forbidden');

    const idorBody = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenB}`,
        'X-Idempotency-Key': `bob-idor-${Date.now()}`
      }
    }, { userId: userAId, targetCurrency: 'EUR', targetAmount: 10 });
    assert(idorBody.statusCode === 403, 'Cross-user trade payload {userId: Alice} by Bob rejected with 403 Forbidden');

    const idorKeyReplay = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenB}`,
        'X-Idempotency-Key': aliceTradeKey // Bob tries to replay Alice's idempotency key
      }
    }, { targetCurrency: 'EUR', targetAmount: 50 });
    assert(idorKeyReplay.statusCode === 403, 'Cross-user X-Idempotency-Key replay by Bob rejected with 403 Forbidden');

    // -----------------------------------------------------------------
    // Group 4: Client UI Auth & Offline Signed-In Guard Verification
    // -----------------------------------------------------------------
    console.log('\n[Group 4: Client UI Auth & Offline Signed-In Guard Verification]');
    const htmlRes = await request({ path: '/', method: 'GET' });
    const jsRes = await request({ path: '/app.js', method: 'GET' });
    assert(htmlRes.rawBody.includes('modalAuth') && htmlRes.rawBody.includes('tabHistory'), 'Client UI serves Login/Register modal and History tab');
    assert(jsRes.rawBody.includes('Offline — Signed-In Read-Only Mode') || htmlRes.rawBody.includes('Offline — Signed-In Read-Only Mode'), 'Client UI displays signed-in offline read-only guard');
    assert(jsRes.rawBody.includes('Cannot execute trade without server confirmation'), 'Client UI blocks writes offline without inventing operations');

  } catch (err) {
    console.error('Unexpected Lab 07 test exception:', err);
    failed++;
  } finally {
    server.close();
    if (fs.existsSync(testDbPath)) {
      try { fs.unlinkSync(testDbPath); } catch {}
    }
    console.log('\n================================================================');
    console.log(`🏁 Lab 07 Auth Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('================================================================');
    if (failed > 0) process.exit(1);
  }
}

runAuthTests();
