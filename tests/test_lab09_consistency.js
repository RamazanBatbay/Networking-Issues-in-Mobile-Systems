/**
 * Lab 09 Automated Verification Test Suite: Transactions & Consistency
 * Demonstrates and proves:
 * 1. Coherent Buy & Sell outcomes: both wallets + transaction ledger + version stamps update atomically
 * 2. Invalid balance rejections (insufficient PLN on BUY, insufficient foreign currency on SELL)
 * 3. Mid-transaction fault rollback proof (atomicity: zero partial debit without credit)
 * 4. Competing concurrent BUY requests (`Promise.all` race): exactly 1 succeeds, competitors rejected, 0 overdraft
 * 5. Competing concurrent SELL requests (`Promise.all` race): exactly 1 succeeds, competitors rejected
 * 6. Stale version-stamp "break" protection (`409 STALE_WALLET_VERSION`)
 */

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { createServer } = require('../server/src/app');
const { createTradeService } = require('../server/src/services/tradeService');

const testDbPath = path.resolve(__dirname, '../server/data/test_lab09.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

const { server, db } = createServer(testDbPath);
const PIPE_NAME = `\\\\.\\pipe\\test-lab09-consistency-${Date.now()}`;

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
        resolve({ statusCode: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runConsistencyTests() {
  console.log('================================================================');
  console.log('⚖️ Lab 09: Transactions, Atomicity & Competing-Request Tests');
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
  console.log('[Server Ready] Listening on IPC socket for Lab 09 consistency tests\n');

  try {
    // Setup fresh user with clean 1,000.00 PLN wallet
    const email = `consistency_${Date.now()}@vizja.pl`;
    await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email, password: 'Password123!', fullName: 'Consistency Tester' });

    const loginRes = await request({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email, password: 'Password123!' });
    const token = loginRes.body.token;
    const userId = loginRes.body.user.id;

    await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `fund-${Date.now()}` }
    }, { amountPln: 1000.00 });

    // -----------------------------------------------------------------
    // Group 1: Coherent Buy & Sell Outcome + DB Verification
    // -----------------------------------------------------------------
    console.log('[Group 1: Coherent Buy & Sell Outcomes]');
    const buyRes = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `buy-ok-${Date.now()}` }
    }, { targetCurrency: 'EUR', targetAmount: 100.00 });

    assert(buyRes.statusCode === 200, 'Valid BUY 100 EUR succeeds (200 OK)');
    assert(buyRes.body.newBalances.EUR === 100 && buyRes.body.newBalances.PLN === 560.1,
      `Coherent update: PLN 1000 -> ${buyRes.body.newBalances.PLN}, EUR 0 -> ${buyRes.body.newBalances.EUR}`);

    const sellRes = await request({
      path: '/api/trade/sell',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `sell-ok-${Date.now()}` }
    }, { sourceCurrency: 'EUR', sourceAmount: 40.00 });
    assert(sellRes.statusCode === 200 && sellRes.body.newBalances.EUR === 60,
      `Valid SELL 40 EUR succeeds; remaining EUR = ${sellRes.body.newBalances.EUR}`);

    // -----------------------------------------------------------------
    // Group 2: Invalid Balance Rejection (Zero DB Mutation)
    // -----------------------------------------------------------------
    console.log('\n[Group 2: Invalid Balance Rejections]');
    const beforeRejectWallets = db.prepare('SELECT currency_code, balance, version FROM wallets WHERE user_id = ?').all(userId);
    const beforeRejectTxCount = db.prepare('SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ?').get(userId).cnt;

    const badBuy = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `buy-bad-${Date.now()}` }
    }, { targetCurrency: 'EUR', targetAmount: 5000.00 });
    assert(badBuy.statusCode === 400 && badBuy.body.error.includes('Insufficient PLN'),
      'Over-budget BUY rejected with 400 Insufficient PLN balance');

    const badSell = await request({
      path: '/api/trade/sell',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'X-Idempotency-Key': `sell-bad-${Date.now()}` }
    }, { sourceCurrency: 'EUR', sourceAmount: 999.00 });
    assert(badSell.statusCode === 400 && badSell.body.error.includes('Insufficient EUR'),
      'Over-budget SELL rejected with 400 Insufficient EUR balance');

    const afterRejectWallets = db.prepare('SELECT currency_code, balance, version FROM wallets WHERE user_id = ?').all(userId);
    const afterRejectTxCount = db.prepare('SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ?').get(userId).cnt;
    assert(JSON.stringify(beforeRejectWallets) === JSON.stringify(afterRejectWallets) && beforeRejectTxCount === afterRejectTxCount,
      'DB wallets, versions, and transaction count remain 100% unchanged after rejected trades');

    // -----------------------------------------------------------------
    // Group 3: Mid-Transaction Fault Rollback Proof (Atomicity)
    // -----------------------------------------------------------------
    console.log('\n[Group 3: Mid-Transaction Failure Atomicity (Rollback)]');
    const directTradeSvc = createTradeService(db);
    let rollbackTriggered = false;
    try {
      directTradeSvc.executeBuy(userId, 'USD', 10, `fault-key-${Date.now()}`, 'hash', {
        beforeCreditHook: () => {
          throw new Error('SIMULATED_CRASH_AFTER_PLN_DEBIT');
        }
      });
    } catch (err) {
      rollbackTriggered = err.message === 'SIMULATED_CRASH_AFTER_PLN_DEBIT';
    }
    const afterFaultWallets = db.prepare('SELECT currency_code, balance, version FROM wallets WHERE user_id = ?').all(userId);
    const afterFaultTxCount = db.prepare('SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ?').get(userId).cnt;
    assert(rollbackTriggered, 'Simulated failure occurred after PLN debit, before USD credit');
    assert(JSON.stringify(beforeRejectWallets) === JSON.stringify(afterFaultWallets) && afterFaultTxCount === beforeRejectTxCount,
      'SQLite ROLLBACK restored PLN balance & left USD and transactions untouched (All-or-Nothing Atomicity)');

    // -----------------------------------------------------------------
    // Group 4: Competing Concurrent BUY Requests Race (Promise.all)
    // -----------------------------------------------------------------
    console.log('\n[Group 4: Competing Concurrent BUY Requests (Double-Spend Prevention)]');
    // Setup second isolated user with exactly 1,000.00 PLN (enough for ONLY ONE 150 EUR purchase ~659.85 PLN)
    const raceEmail = `race_${Date.now()}@vizja.pl`;
    await request({
      path: '/api/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: raceEmail, password: 'Password123!', fullName: 'Race User' });
    const raceLogin = await request({
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: raceEmail, password: 'Password123!' });
    const raceToken = raceLogin.body.token;
    const raceUserId = raceLogin.body.user.id;

    await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${raceToken}`, 'X-Idempotency-Key': `race-fund-${Date.now()}` }
    }, { amountPln: 1000.00 });

    // Fire 5 simultaneous BUY 150 EUR requests with 5 distinct idempotency keys
    const competingBuys = Array.from({ length: 5 }, (_, idx) =>
      request({
        path: '/api/trade/buy',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${raceToken}`,
          'X-Idempotency-Key': `race-buy-${Date.now()}-${idx}`
        }
      }, { targetCurrency: 'EUR', targetAmount: 150.00 })
    );

    const buyOutcomes = await Promise.all(competingBuys);
    const buySuccesses = buyOutcomes.filter(r => r.statusCode === 200);
    const buyRejections = buyOutcomes.filter(r => r.statusCode === 400);

    assert(buySuccesses.length === 1, `Exactly 1 competing BUY succeeded (got ${buySuccesses.length})`);
    assert(buyRejections.length === 4, `All 4 competing over-budget BUYs rejected with 400 (got ${buyRejections.length})`);

    const racePln = db.prepare("SELECT balance, version FROM wallets WHERE user_id = ? AND currency_code = 'PLN'").get(raceUserId);
    const raceEur = db.prepare("SELECT balance, version FROM wallets WHERE user_id = ? AND currency_code = 'EUR'").get(raceUserId);
    const raceBuyTxCount = db.prepare("SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ? AND transaction_type = 'BUY'").get(raceUserId).cnt;

    assert(racePln.balance >= 0 && raceEur.balance === 150, `DB shows non-negative PLN (${racePln.balance}) and exactly 150 EUR`);
    assert(raceBuyTxCount === 1, `DB transactions table holds exactly 1 BUY record (got ${raceBuyTxCount})`);

    // -----------------------------------------------------------------
    // Group 5: Competing Concurrent SELL Requests Race (Promise.all)
    // -----------------------------------------------------------------
    console.log('\n[Group 5: Competing Concurrent SELL Requests]');
    // User now holds 150 EUR; fire 4 simultaneous SELL 100 EUR requests
    const competingSells = Array.from({ length: 4 }, (_, idx) =>
      request({
        path: '/api/trade/sell',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${raceToken}`,
          'X-Idempotency-Key': `race-sell-${Date.now()}-${idx}`
        }
      }, { sourceCurrency: 'EUR', sourceAmount: 100.00 })
    );

    const sellOutcomes = await Promise.all(competingSells);
    const sellSuccesses = sellOutcomes.filter(r => r.statusCode === 200);
    const sellRejections = sellOutcomes.filter(r => r.statusCode === 400);

    assert(sellSuccesses.length === 1, `Exactly 1 competing SELL succeeded (got ${sellSuccesses.length})`);
    assert(sellRejections.length === 3, `All 3 competing SELLs rejected with 400 (got ${sellRejections.length})`);

    const finalEur = db.prepare("SELECT balance FROM wallets WHERE user_id = ? AND currency_code = 'EUR'").get(raceUserId).balance;
    assert(finalEur === 50, `Authoritative DB EUR balance is exactly 50.00 (got ${finalEur})`);

    // -----------------------------------------------------------------
    // Group 6: Version Stamp "Break" Check (409 STALE_WALLET_VERSION)
    // -----------------------------------------------------------------
    console.log('\n[Group 6: Stale Version-Stamp Break Protection]');
    const balSnapshot = await request({
      path: '/api/wallet/balances',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${raceToken}` }
    });
    const stalePlnVersion = balSnapshot.body.wallets.find(w => w.currency === 'PLN').version;

    // Another session/device funds 200 PLN, advancing PLN version stamp
    await request({
      path: '/api/wallet/fund',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${raceToken}`, 'X-Idempotency-Key': `concurrent-fund-${Date.now()}` }
    }, { amountPln: 200.00 });

    // Disconnected client attempts trade using outdated expectedVersion
    const staleTrade = await request({
      path: '/api/trade/buy',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${raceToken}`, 'X-Idempotency-Key': `stale-ver-${Date.now()}` }
    }, { targetCurrency: 'EUR', targetAmount: 10, expectedVersion: stalePlnVersion });

    assert(staleTrade.statusCode === 409 && staleTrade.body.code === 'STALE_WALLET_VERSION',
      'Stale cached version breaks operation with 409 STALE_WALLET_VERSION');

  } catch (err) {
    console.error('Unexpected Lab 09 test error:', err);
    failed++;
  } finally {
    await new Promise(resolve => server.close(resolve));
    try { db.close(); } catch {}
    if (fs.existsSync(testDbPath)) {
      try { fs.unlinkSync(testDbPath); } catch {}
    }
    console.log('\n================================================================');
    console.log(`🏁 Lab 09 Consistency Test Summary: ${passed} Passed, ${failed} Failed`);
    console.log('================================================================');
    if (failed > 0) process.exit(1);
  }
}

runConsistencyTests();
