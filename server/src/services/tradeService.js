/**
 * Trade Execution Service
 * Handles authoritative multi-currency buy/sell transactions.
 * Enforces atomic balances update, check constraint integrity, and idempotency recording.
 */
const { runInTransaction } = require('../db/database');
const config = require('../config');

function createTradeService(db) {
  const getRateStmt = db.prepare(`
    SELECT currency_code, buy_rate, sell_rate, mid_rate FROM rates_cache WHERE currency_code = ?
  `);

  const getBalanceStmt = db.prepare(`
    SELECT balance FROM wallets WHERE user_id = ? AND currency_code = ?
  `);

  function executeBuy(userId, targetCurrency, targetAmount, idempotencyKey, requestHash) {
    const rateRow = getRateStmt.get(targetCurrency);
    if (!rateRow) {
      const err = new Error(`Unsupported currency code: ${targetCurrency}`);
      err.status = 400;
      throw err;
    }

    const appliedRate = rateRow.sell_rate; // User buys at the exchange's sell rate
    const plnCost = parseFloat((targetAmount * appliedRate).toFixed(4));

    return runInTransaction(db, () => {
      // 1. Check PLN balance
      const plnWallet = getBalanceStmt.get(userId, 'PLN');
      const currentPln = plnWallet ? plnWallet.balance : 0;

      if (currentPln < plnCost) {
        const err = new Error(`Insufficient PLN balance. Required: ${plnCost} PLN, Available: ${currentPln} PLN.`);
        err.status = 400;
        throw err;
      }

      // 2. Deduct PLN
      const deductPln = db.prepare(`
        UPDATE wallets SET balance = balance - ?, updated_at = datetime('now')
        WHERE user_id = ? AND currency_code = 'PLN'
      `);
      deductPln.run(plnCost, userId);

      // 3. Credit Target Currency
      const creditTarget = db.prepare(`
        INSERT INTO wallets (user_id, currency_code, balance)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id, currency_code) DO UPDATE SET
          balance = balance + excluded.balance,
          updated_at = datetime('now')
      `);
      creditTarget.run(userId, targetCurrency, targetAmount);

      // 4. Record into IDEMPOTENCY_KEYS first to satisfy FOREIGN KEY in transactions
      const expiresAt = new Date(Date.now() + config.idempotencyTtlMs).toISOString();
      const insertKey = db.prepare(`
        INSERT INTO idempotency_keys (
          key, user_id, request_path, request_hash, status_code, response_body, expires_at
        ) VALUES (?, ?, '/api/trade/buy', ?, 200, '', ?)
      `);
      insertKey.run(idempotencyKey, userId, requestHash, expiresAt);

      // 5. Log in TRANSACTIONS
      const insertTx = db.prepare(`
        INSERT INTO transactions (
          user_id, transaction_type, source_currency, source_amount,
          target_currency, target_amount, exchange_rate, idempotency_key
        ) VALUES (?, 'BUY', 'PLN', ?, ?, ?, ?, ?)
      `);
      const txRes = insertTx.run(userId, plnCost, targetCurrency, targetAmount, appliedRate, idempotencyKey);

      // 6. Fetch updated balances
      const newPln = getBalanceStmt.get(userId, 'PLN').balance;
      const newTarget = getBalanceStmt.get(userId, targetCurrency).balance;

      const responsePayload = {
        transactionId: txRes.lastInsertRowid,
        transactionType: 'BUY',
        sourceCurrency: 'PLN',
        sourceAmountDeducted: parseFloat(plnCost.toFixed(2)),
        targetCurrency,
        targetAmountCredited: parseFloat(targetAmount.toFixed(4)),
        appliedRate,
        newBalances: {
          PLN: parseFloat(newPln.toFixed(2)),
          [targetCurrency]: parseFloat(newTarget.toFixed(4))
        },
        idempotencyKey,
        executedAt: new Date().toISOString()
      };

      // 7. Update IDEMPOTENCY_KEYS with full response body
      const updateKey = db.prepare(`
        UPDATE idempotency_keys SET response_body = ? WHERE key = ?
      `);
      updateKey.run(JSON.stringify(responsePayload), idempotencyKey);

      return responsePayload;
    });
  }

  function executeSell(userId, sourceCurrency, sourceAmount, idempotencyKey, requestHash) {
    const rateRow = getRateStmt.get(sourceCurrency);
    if (!rateRow) {
      const err = new Error(`Unsupported currency code: ${sourceCurrency}`);
      err.status = 400;
      throw err;
    }

    const appliedRate = rateRow.buy_rate; // User sells at the exchange's buy rate
    const plnGain = parseFloat((sourceAmount * appliedRate).toFixed(4));

    return runInTransaction(db, () => {
      // 1. Check foreign currency balance
      const sourceWallet = getBalanceStmt.get(userId, sourceCurrency);
      const currentSource = sourceWallet ? sourceWallet.balance : 0;

      if (currentSource < sourceAmount) {
        const err = new Error(`Insufficient ${sourceCurrency} balance. Required: ${sourceAmount}, Available: ${currentSource}.`);
        err.status = 400;
        throw err;
      }

      // 2. Deduct foreign currency
      const deductSource = db.prepare(`
        UPDATE wallets SET balance = balance - ?, updated_at = datetime('now')
        WHERE user_id = ? AND currency_code = ?
      `);
      deductSource.run(sourceAmount, userId, sourceCurrency);

      // 3. Credit PLN
      const creditPln = db.prepare(`
        UPDATE wallets SET balance = balance + ?, updated_at = datetime('now')
        WHERE user_id = ? AND currency_code = 'PLN'
      `);
      creditPln.run(plnGain, userId);

      // 4. Record into IDEMPOTENCY_KEYS first to satisfy FOREIGN KEY in transactions
      const expiresAt = new Date(Date.now() + config.idempotencyTtlMs).toISOString();
      const insertKey = db.prepare(`
        INSERT INTO idempotency_keys (
          key, user_id, request_path, request_hash, status_code, response_body, expires_at
        ) VALUES (?, ?, '/api/trade/sell', ?, 200, '', ?)
      `);
      insertKey.run(idempotencyKey, userId, requestHash, expiresAt);

      // 5. Log in TRANSACTIONS
      const insertTx = db.prepare(`
        INSERT INTO transactions (
          user_id, transaction_type, source_currency, source_amount,
          target_currency, target_amount, exchange_rate, idempotency_key
        ) VALUES (?, 'SELL', ?, ?, 'PLN', ?, ?, ?)
      `);
      const txRes = insertTx.run(userId, sourceCurrency, sourceAmount, plnGain, appliedRate, idempotencyKey);

      // 6. Fetch updated balances
      const newPln = getBalanceStmt.get(userId, 'PLN').balance;
      const newSource = getBalanceStmt.get(userId, sourceCurrency).balance;

      const responsePayload = {
        transactionId: txRes.lastInsertRowid,
        transactionType: 'SELL',
        sourceCurrency,
        sourceAmountDeducted: parseFloat(sourceAmount.toFixed(4)),
        targetCurrency: 'PLN',
        targetAmountCredited: parseFloat(plnGain.toFixed(2)),
        appliedRate,
        newBalances: {
          PLN: parseFloat(newPln.toFixed(2)),
          [sourceCurrency]: parseFloat(newSource.toFixed(4))
        },
        idempotencyKey,
        executedAt: new Date().toISOString()
      };

      // 7. Update IDEMPOTENCY_KEYS with full response body
      const updateKey = db.prepare(`
        UPDATE idempotency_keys SET response_body = ? WHERE key = ?
      `);
      updateKey.run(JSON.stringify(responsePayload), idempotencyKey);

      return responsePayload;
    });
  }

  return {
    executeBuy,
    executeSell
  };
}

module.exports = { createTradeService };
