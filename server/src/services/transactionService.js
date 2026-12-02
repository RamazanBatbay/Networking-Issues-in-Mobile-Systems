/**
 * Transaction Audit Service (Read Path)
 * Queries user-scoped transaction records from the authoritative ledger.
 */
function createTransactionService(db) {
  function getHistoryByUser(userId, page = 1, limit = 20) {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const safePage = Math.max(parseInt(page, 10) || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const countRow = db.prepare(`
      SELECT COUNT(*) as total FROM transactions WHERE user_id = ?
    `).get(userId);

    const rows = db.prepare(`
      SELECT id, transaction_type, source_currency, source_amount,
             target_currency, target_amount, exchange_rate, idempotency_key, executed_at
      FROM transactions
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `).all(userId, safeLimit, offset);

    return {
      userId,
      totalCount: countRow ? countRow.total : 0,
      page: safePage,
      limit: safeLimit,
      transactions: rows.map(tx => ({
        id: tx.id,
        type: tx.transaction_type,
        sourceCurrency: tx.source_currency,
        sourceAmount: parseFloat(tx.source_amount),
        targetCurrency: tx.target_currency,
        targetAmount: parseFloat(tx.target_amount),
        exchangeRate: parseFloat(tx.exchange_rate),
        idempotencyKey: tx.idempotency_key,
        executedAt: tx.executed_at
      }))
    };
  }

  return { getHistoryByUser };
}

module.exports = { createTransactionService };
