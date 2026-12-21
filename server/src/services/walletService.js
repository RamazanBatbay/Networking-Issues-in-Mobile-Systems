/**
 * Wallet Service (Complete Write Path: Funding, and Read Path: Balances)
 * Handles multi-currency wallet queries and atomic simulated account funding.
 */
const { runInTransaction } = require('../db/database');
const config = require('../config');

function createWalletService(db) {
  const getWalletsStmt = db.prepare(`
    SELECT currency_code, balance, version, updated_at
    FROM wallets
    WHERE user_id = ?
    ORDER BY CASE WHEN currency_code = 'PLN' THEN 1 ELSE 2 END, currency_code ASC
  `);

  const getRatesStmt = db.prepare(`
    SELECT currency_code, mid_rate FROM rates_cache
  `);

  function getBalances(userId) {
    const wallets = getWalletsStmt.all(userId);
    const ratesRows = getRatesStmt.all();

    const rateMap = { PLN: 1.0 };
    for (const r of ratesRows) {
      rateMap[r.currency_code] = r.mid_rate;
    }

    let portfolioTotalPln = 0;
    let totalVersion = 0;
    const formattedWallets = wallets.map(w => {
      const balance = parseFloat(w.balance);
      const rate = rateMap[w.currency_code] || 1.0;
      const valueInPln = balance * rate;
      portfolioTotalPln += valueInPln;
      const version = Number(w.version || 1);
      totalVersion += version;

      return {
        currency: w.currency_code,
        balance: parseFloat(balance.toFixed(4)),
        valueInPln: parseFloat(valueInPln.toFixed(2)),
        version,
        updatedAt: w.updated_at
      };
    });

    return {
      userId,
      walletVersion: totalVersion,
      portfolioTotalPln: parseFloat(portfolioTotalPln.toFixed(2)),
      wallets: formattedWallets,
      lastSyncedAt: new Date().toISOString()
    };
  }

  /**
   * Complete Write Path: Simulated Account Funding
   * Atomically increments PLN balance and version stamp, writes ledger record, and stores idempotency response.
   */
  function fundSimulatedWallet(userId, amountPln, idempotencyKey, requestHash, requestPath = '/api/wallet/fund') {
    return runInTransaction(db, () => {
      // 1. Update or initialize PLN wallet balance + increment version stamp
      const updateBalance = db.prepare(`
        UPDATE wallets
        SET balance = balance + ?, version = version + 1, updated_at = datetime('now')
        WHERE user_id = ? AND currency_code = 'PLN'
      `);

      const updateRes = updateBalance.run(amountPln, userId);
      if (updateRes.changes === 0) {
        // If wallet didn't exist, create it
        const insertWallet = db.prepare(`
          INSERT INTO wallets (user_id, currency_code, balance, version)
          VALUES (?, 'PLN', ?, 1)
        `);
        insertWallet.run(userId, amountPln);
      }

      // 2. Fetch updated balance & version stamp
      const getPln = db.prepare(`
        SELECT balance, version FROM wallets WHERE user_id = ? AND currency_code = 'PLN'
      `);
      const plnRow = getPln.get(userId);
      const newBalance = plnRow.balance;

      // 3. Insert Idempotency Key record first to satisfy FOREIGN KEY in transactions
      const expiresAt = new Date(Date.now() + config.idempotencyTtlMs).toISOString();
      const insertKey = db.prepare(`
        INSERT INTO idempotency_keys (
          key, user_id, request_path, request_hash, status_code, response_body, expires_at
        ) VALUES (?, ?, ?, ?, 200, '', ?)
      `);
      insertKey.run(idempotencyKey, userId, requestPath, requestHash, expiresAt);

      // 4. Write Authoritative Transaction Record
      const insertTx = db.prepare(`
        INSERT INTO transactions (
          user_id, transaction_type, source_currency, source_amount,
          target_currency, target_amount, exchange_rate, idempotency_key
        ) VALUES (?, 'FUND', 'PLN', ?, 'PLN', ?, 1.0, ?)
      `);
      const txRes = insertTx.run(userId, amountPln, amountPln, idempotencyKey);

      // 5. Construct authoritatively committed response
      const responsePayload = {
        transactionId: txRes.lastInsertRowid,
        transactionType: 'FUND',
        currency: 'PLN',
        amountFunded: parseFloat(amountPln.toFixed(2)),
        newBalance: parseFloat(newBalance.toFixed(2)),
        walletVersion: Number(plnRow.version || 1),
        simulated: true,
        idempotencyKey,
        executedAt: new Date().toISOString()
      };

      // 6. Update IDEMPOTENCY_KEYS table with completed response payload
      const updateKeyBody = db.prepare(`
        UPDATE idempotency_keys SET response_body = ? WHERE key = ?
      `);
      updateKeyBody.run(JSON.stringify(responsePayload), idempotencyKey);

      return responsePayload;
    });
  }

  return {
    getBalances,
    fundSimulatedWallet
  };
}

module.exports = { createWalletService };
