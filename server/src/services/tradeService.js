/**
 * Trade Execution Service
 * Handles authoritative multi-currency buy/sell transactions.
 * Enforces ACID atomicity (BEGIN IMMEDIATE), consistency (balance >= 0),
 * isolation under competing requests, optimistic version-stamp break checks,
 * and idempotency recording.
 */
const { runInTransaction } = require('../db/database');
const config = require('../config');

function createTradeService(db) {
  const getRateStmt = db.prepare(`
    SELECT currency_code, buy_rate, sell_rate, mid_rate FROM rates_cache WHERE currency_code = ?
  `);

  const getWalletStmt = db.prepare(`
    SELECT balance, version FROM wallets WHERE user_id = ? AND currency_code = ?
  `);

  function executeBuy(userId, targetCurrency, targetAmount, idempotencyKey, requestHash, options = {}) {
    const rateRow = getRateStmt.get(targetCurrency);
    if (!rateRow) {
      const err = new Error(`Unsupported currency code: ${targetCurrency}`);
      err.status = 400;
      throw err;
    }

    const appliedRate = rateRow.sell_rate; // User buys at the exchange's sell rate
    const plnCost = parseFloat((targetAmount * appliedRate).toFixed(4));

    if (plnCost <= 0) {
      const err = new Error('Validation Error: Computed PLN cost must be greater than zero.');
      err.status = 400;
      throw err;
    }

    return runInTransaction(db, () => {
      // 1. Read authoritative PLN balance & version stamp inside IMMEDIATE lock
      const plnWallet = getWalletStmt.get(userId, 'PLN');
      const currentPln = plnWallet ? plnWallet.balance : 0;
      const currentPlnVersion = plnWallet ? Number(plnWallet.version || 1) : 1;

      // 1b. Optional version-stamp check ("Break" if local copy is stale)
      if (options.expectedVersion !== undefined && options.expectedVersion !== null) {
        if (Number(options.expectedVersion) !== currentPlnVersion) {
          const err = new Error(
            `Operation broken: Wallet state changed on server (expected version ${options.expectedVersion}, current version ${currentPlnVersion}). Refresh balances and retry.`
          );
          err.status = 409;
          err.code = 'STALE_WALLET_VERSION';
          throw err;
        }
      }

      if (currentPln < plnCost) {
        const err = new Error(`Insufficient PLN balance. Required: ${plnCost} PLN, Available: ${currentPln} PLN.`);
        err.status = 400;
        throw err;
      }

      // 2. Deduct PLN & increment version stamp
      const deductPln = db.prepare(`
        UPDATE wallets
        SET balance = ROUND(balance - ?, 4), version = version + 1, updated_at = datetime('now')
        WHERE user_id = ? AND currency_code = 'PLN' AND balance >= ?
      `);
      const deductRes = deductPln.run(plnCost, userId, plnCost);
      if (deductRes.changes === 0) {
        const err = new Error(`Insufficient PLN balance for atomic deduction.`);
        err.status = 400;
        throw err;
      }

      // Optional mid-transaction fault injection hook for atomicity/rollback verification tests
      if (typeof options.beforeCreditHook === 'function') {
        options.beforeCreditHook();
      }

      // 3. Credit Target Currency & increment version stamp
      const creditTarget = db.prepare(`
        INSERT INTO wallets (user_id, currency_code, balance, version)
        VALUES (?, ?, ?, 1)
        ON CONFLICT(user_id, currency_code) DO UPDATE SET
          balance = ROUND(balance + excluded.balance, 4),
          version = version + 1,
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

      // 6. Fetch updated balances & version stamps
      const newPlnRow = getWalletStmt.get(userId, 'PLN');
      const newTargetRow = getWalletStmt.get(userId, targetCurrency);

      const responsePayload = {
        transactionId: txRes.lastInsertRowid,
        transactionType: 'BUY',
        sourceCurrency: 'PLN',
        sourceAmountDeducted: parseFloat(plnCost.toFixed(2)),
        targetCurrency,
        targetAmountCredited: parseFloat(targetAmount.toFixed(4)),
        appliedRate,
        newBalances: {
          PLN: parseFloat(newPlnRow.balance.toFixed(2)),
          [targetCurrency]: parseFloat(newTargetRow.balance.toFixed(4))
        },
        versions: {
          PLN: Number(newPlnRow.version),
          [targetCurrency]: Number(newTargetRow.version)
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

  function executeSell(userId, sourceCurrency, sourceAmount, idempotencyKey, requestHash, options = {}) {
    const rateRow = getRateStmt.get(sourceCurrency);
    if (!rateRow) {
      const err = new Error(`Unsupported currency code: ${sourceCurrency}`);
      err.status = 400;
      throw err;
    }

    const appliedRate = rateRow.buy_rate; // User sells at the exchange's buy rate
    const plnGain = parseFloat((sourceAmount * appliedRate).toFixed(4));

    if (plnGain <= 0) {
      const err = new Error('Validation Error: Computed PLN return must be greater than zero.');
      err.status = 400;
      throw err;
    }

    return runInTransaction(db, () => {
      // 1. Check authoritative foreign currency balance & version inside IMMEDIATE lock
      const sourceWallet = getWalletStmt.get(userId, sourceCurrency);
      const currentSource = sourceWallet ? sourceWallet.balance : 0;
      const currentSourceVersion = sourceWallet ? Number(sourceWallet.version || 1) : 1;

      if (options.expectedVersion !== undefined && options.expectedVersion !== null) {
        if (Number(options.expectedVersion) !== currentSourceVersion) {
          const err = new Error(
            `Operation broken: Wallet state changed on server (expected version ${options.expectedVersion}, current version ${currentSourceVersion}). Refresh balances and retry.`
          );
          err.status = 409;
          err.code = 'STALE_WALLET_VERSION';
          throw err;
        }
      }

      if (currentSource < sourceAmount) {
        const err = new Error(`Insufficient ${sourceCurrency} balance. Required: ${sourceAmount}, Available: ${currentSource}.`);
        err.status = 400;
        throw err;
      }

      // 2. Deduct foreign currency & increment version stamp
      const deductSource = db.prepare(`
        UPDATE wallets
        SET balance = ROUND(balance - ?, 4), version = version + 1, updated_at = datetime('now')
        WHERE user_id = ? AND currency_code = ? AND balance >= ?
      `);
      const deductRes = deductSource.run(sourceAmount, userId, sourceCurrency, sourceAmount);
      if (deductRes.changes === 0) {
        const err = new Error(`Insufficient ${sourceCurrency} balance for atomic deduction.`);
        err.status = 400;
        throw err;
      }

      if (typeof options.beforeCreditHook === 'function') {
        options.beforeCreditHook();
      }

      // 3. Credit PLN & increment version stamp
      const creditPln = db.prepare(`
        INSERT INTO wallets (user_id, currency_code, balance, version)
        VALUES (?, 'PLN', ?, 1)
        ON CONFLICT(user_id, currency_code) DO UPDATE SET
          balance = ROUND(balance + excluded.balance, 4),
          version = version + 1,
          updated_at = datetime('now')
      `);
      creditPln.run(userId, plnGain);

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

      // 6. Fetch updated balances & version stamps
      const newPlnRow = getWalletStmt.get(userId, 'PLN');
      const newSourceRow = getWalletStmt.get(userId, sourceCurrency);

      const responsePayload = {
        transactionId: txRes.lastInsertRowid,
        transactionType: 'SELL',
        sourceCurrency,
        sourceAmountDeducted: parseFloat(sourceAmount.toFixed(4)),
        targetCurrency: 'PLN',
        targetAmountCredited: parseFloat(plnGain.toFixed(2)),
        appliedRate,
        newBalances: {
          PLN: parseFloat(newPlnRow.balance.toFixed(2)),
          [sourceCurrency]: parseFloat(newSourceRow.balance.toFixed(4))
        },
        versions: {
          PLN: Number(newPlnRow.version),
          [sourceCurrency]: Number(newSourceRow.version)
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
