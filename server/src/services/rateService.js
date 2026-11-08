/**
 * Exchange Rate Service (Read Path)
 * Retrieves official or cached rates from the rates_cache database.
 * Computes freshness indicators and prepares client response.
 */
function createRateService(db) {
  const getRatesStmt = db.prepare(`
    SELECT currency_code, currency_name, buy_rate, sell_rate, mid_rate, source, last_retrieved_at
    FROM rates_cache
    ORDER BY currency_code ASC
  `);

  function getLatestRates() {
    const rows = getRatesStmt.all();

    const rates = rows.map(r => ({
      currency: r.currency_name,
      code: r.currency_code,
      buyRate: r.buy_rate,
      sellRate: r.sell_rate,
      midRate: r.mid_rate
    }));

    const lastUpdated = rows.length > 0 ? rows[0].last_retrieved_at : new Date().toISOString();

    return {
      source: 'National Bank of Poland (NBP API Tables A & C)',
      serverTimestamp: new Date().toISOString(),
      ratesPublishedAt: lastUpdated,
      ratesCount: rates.length,
      rates
    };
  }

  function getRate(currencyCode) {
    const stmt = db.prepare(`
      SELECT currency_code, currency_name, buy_rate, sell_rate, mid_rate, last_retrieved_at
      FROM rates_cache
      WHERE currency_code = ?
    `);
    return stmt.get(currencyCode);
  }

  return {
    getLatestRates,
    getRate
  };
}

module.exports = { createRateService };

