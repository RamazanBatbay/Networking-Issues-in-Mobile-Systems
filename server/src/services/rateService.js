/**
 * Exchange Rate Service (NBP External API Integration + SQLite Cache Fallback)
 * Integrates live current (Tables A & C) and historical (Table A) rates
 * from the National Bank of Poland (NBP) Web API.
 * Explicitly reports external-data status and handles unavailable upstream sources.
 */
const config = require('../config');

const CURRENCY_NAMES = {
  EUR: 'Euro',
  USD: 'US Dollar',
  GBP: 'British Pound',
  CHF: 'Swiss Franc'
};

function createRateService(db, options = {}) {
  const nbpBaseUrl = (options.nbpBaseUrl || config.nbpBaseUrl).replace(/\/$/, '');
  const cacheTtlMs = options.cacheTtlMs !== undefined ? options.cacheTtlMs : config.nbpCacheTtlMs;
  const timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : config.nbpTimeoutMs;
  const fetchImpl = options.fetchImpl || global.fetch;

  const getRatesStmt = db.prepare(`
    SELECT currency_code, currency_name, buy_rate, sell_rate, mid_rate, effective_date, source, last_retrieved_at
    FROM rates_cache
    ORDER BY currency_code ASC
  `);

  const upsertRateStmt = db.prepare(`
    INSERT INTO rates_cache (currency_code, currency_name, buy_rate, sell_rate, mid_rate, effective_date, source, last_retrieved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(currency_code) DO UPDATE SET
      currency_name = excluded.currency_name,
      buy_rate = excluded.buy_rate,
      sell_rate = excluded.sell_rate,
      mid_rate = excluded.mid_rate,
      effective_date = excluded.effective_date,
      source = excluded.source,
      last_retrieved_at = excluded.last_retrieved_at;
  `);

  async function fetchNbpJson(urlPath) {
    if (typeof fetchImpl !== 'function') {
      throw new Error('HTTP fetch implementation unavailable in runtime');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(`${nbpBaseUrl}${urlPath}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
      if (!response.ok) {
        const err = new Error(`NBP API returned HTTP ${response.status} ${response.statusText}`);
        err.status = response.status;
        throw err;
      }
      return await response.json();
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error(`NBP API request timed out after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function isServerCacheFresh(rows) {
    if (!rows || rows.length === 0) return false;
    // Do not treat initial simulated seed as fresh live NBP data if live fetch is requested
    const first = rows[0];
    if (!first.source || first.source.includes('SIMULATED')) return false;
    const retrievedIso = first.last_retrieved_at.includes('T')
      ? first.last_retrieved_at
      : `${first.last_retrieved_at.replace(' ', 'T')}Z`;
    const ageMs = Date.now() - Date.parse(retrievedIso);
    return !Number.isNaN(ageMs) && ageMs >= 0 && ageMs < cacheTtlMs;
  }

  async function syncLiveCurrentRates() {
    // Query Table A (mid rates) and Table C (bid/ask buy & sell rates) from NBP API
    const [tableAData, tableCData] = await Promise.all([
      fetchNbpJson('/tables/A/?format=json'),
      fetchNbpJson('/tables/C/?format=json')
    ]);

    const tableA = Array.isArray(tableAData) ? tableAData[0] : tableAData;
    const tableC = Array.isArray(tableCData) ? tableCData[0] : tableCData;

    if (!tableA || !Array.isArray(tableA.rates)) {
      throw new Error('Malformed NBP Table A response');
    }

    const midMap = {};
    for (const entry of tableA.rates) {
      if (CURRENCY_NAMES[entry.code]) {
        midMap[entry.code] = entry.mid;
      }
    }

    const bidAskMap = {};
    if (tableC && Array.isArray(tableC.rates)) {
      for (const entry of tableC.rates) {
        if (CURRENCY_NAMES[entry.code]) {
          bidAskMap[entry.code] = { bid: entry.bid, ask: entry.ask };
        }
      }
    }

    const effectiveDate = tableA.effectiveDate || (tableC && tableC.effectiveDate) || new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();

    for (const code of Object.keys(CURRENCY_NAMES)) {
      const mid = midMap[code];
      if (!mid) continue;
      const spread = bidAskMap[code];
      const buyRate = spread ? spread.bid : parseFloat((mid * 0.99).toFixed(4));
      const sellRate = spread ? spread.ask : parseFloat((mid * 1.01).toFixed(4));

      upsertRateStmt.run(
        code,
        CURRENCY_NAMES[code],
        buyRate,
        sellRate,
        mid,
        effectiveDate,
        'NBP_LIVE_API',
        nowIso
      );
    }

    return effectiveDate;
  }

  async function getLatestRates({ forceRefresh = false, simulateFailure = false, strictExternal = false } = {}) {
    const existingRows = getRatesStmt.all();
    let externalError = null;
    let externalSourceStatus = 'NBP_SERVER_CACHE';
    let isCachedFallback = false;

    if (simulateFailure) {
      externalError = 'Simulated External Outage: National Bank of Poland (NBP) API is unreachable.';
      externalSourceStatus = 'NBP_UNAVAILABLE_CACHED_FALLBACK';
      isCachedFallback = true;
    } else if (forceRefresh || !isServerCacheFresh(existingRows)) {
      try {
        await syncLiveCurrentRates();
        externalSourceStatus = 'LIVE_NBP';
      } catch (err) {
        externalError = err.message;
        externalSourceStatus = 'NBP_UNAVAILABLE_CACHED_FALLBACK';
        isCachedFallback = true;
      }
    }

    const rows = getRatesStmt.all();

    if ((externalError && strictExternal) || rows.length === 0) {
      const err = new Error(`External Data Unavailable: ${externalError || 'No exchange rate data available.'}`);
      err.status = 503;
      err.code = 'EXTERNAL_DATA_UNAVAILABLE';
      err.externalSourceStatus = 'NBP_UNAVAILABLE';
      err.fallbackAvailable = rows.length > 0;
      throw err;
    }

    const isSimulated = rows.length > 0 && rows[0].source && rows[0].source.includes('SIMULATED');
    const rates = rows.map(r => ({
      currency: r.currency_name,
      code: r.currency_code,
      buyRate: r.buy_rate,
      sellRate: r.sell_rate,
      midRate: r.mid_rate,
      effectiveDate: r.effective_date || null
    }));

    const lastUpdated = rows.length > 0 ? rows[0].last_retrieved_at : new Date().toISOString();

    return {
      source: externalError
        ? `Cached / Substitute Fallback (NBP Unavailable: ${externalError})`
        : isSimulated
          ? 'Documented Test Substitute (Simulated NBP Table A & C)'
          : 'National Bank of Poland (NBP API Tables A & C)',
      externalSourceStatus,
      isCachedFallback: Boolean(isCachedFallback || isSimulated),
      externalError,
      effectiveDate: rows[0]?.effective_date || null,
      serverTimestamp: new Date().toISOString(),
      ratesPublishedAt: lastUpdated,
      ratesCount: rates.length,
      rates
    };
  }

  async function getHistoricalRates(currencyCode, days = 30, { forceRefresh = false, simulateFailure = false, strictExternal = false } = {}) {
    const code = String(currencyCode || '').toUpperCase().trim();
    if (!CURRENCY_NAMES[code]) {
      const err = new Error(`Validation Error: Unsupported currency '${currencyCode}'. Use EUR, USD, GBP, or CHF.`);
      err.status = 400;
      throw err;
    }

    const safeDays = Math.min(Math.max(parseInt(days, 10) || 30, 1), 90);
    let externalError = null;
    let externalSourceStatus = 'NBP_HISTORY_CACHE';
    let isCachedFallback = false;

    if (simulateFailure) {
      externalError = 'Simulated External Outage: NBP historical rates endpoint unreachable.';
      externalSourceStatus = 'NBP_UNAVAILABLE_CACHED_FALLBACK';
      isCachedFallback = true;
    } else {
      try {
        const data = await fetchNbpJson(`/rates/A/${code}/last/${safeDays}/?format=json`);
        if (!data || !Array.isArray(data.rates)) {
          throw new Error('Malformed NBP historical rates response');
        }

        const upsertHistory = db.prepare(`
          INSERT INTO rates_history_cache (currency_code, effective_date, mid_rate, source, retrieved_at)
          VALUES (?, ?, ?, 'NBP_LIVE_API', datetime('now'))
          ON CONFLICT(currency_code, effective_date) DO UPDATE SET
            mid_rate = excluded.mid_rate,
            source = excluded.source,
            retrieved_at = excluded.retrieved_at;
        `);

        // Live data supersedes seeded substitute rows (seed covers weekends NBP never publishes, so they'd never be overwritten)
        db.prepare(`DELETE FROM rates_history_cache WHERE currency_code = ? AND source LIKE '%SIMULATED%'`).run(code);
        for (const pt of data.rates) {
          upsertHistory.run(code, pt.effectiveDate, pt.mid);
        }
        externalSourceStatus = 'LIVE_NBP';
      } catch (err) {
        externalError = err.message;
        externalSourceStatus = 'NBP_UNAVAILABLE_CACHED_FALLBACK';
        isCachedFallback = true;
      }
    }

    const rows = db.prepare(`
      SELECT effective_date, mid_rate, source, retrieved_at
      FROM rates_history_cache
      WHERE currency_code = ?
      ORDER BY effective_date DESC
      LIMIT ?
    `).all(code, safeDays);

    if ((externalError && strictExternal) || rows.length === 0) {
      const err = new Error(`External Historical Data Unavailable: ${externalError || 'No cached history found.'}`);
      err.status = 503;
      err.code = 'EXTERNAL_DATA_UNAVAILABLE';
      err.externalSourceStatus = 'NBP_UNAVAILABLE';
      err.fallbackAvailable = rows.length > 0;
      throw err;
    }

    // Sort chronologically ascending for charting
    const ordered = rows.slice().reverse();
    const isSimulated = ordered.some(r => r.source && r.source.includes('SIMULATED'));

    return {
      currency: code,
      currencyName: CURRENCY_NAMES[code],
      source: externalError
        ? `Cached / Substitute Fallback (NBP Unavailable: ${externalError})`
        : isSimulated
          ? 'Documented Test Substitute (Simulated NBP History)'
          : 'National Bank of Poland (NBP API Table A History)',
      externalSourceStatus,
      isCachedFallback: Boolean(isCachedFallback || isSimulated),
      externalError,
      startDate: ordered[0].effective_date,
      endDate: ordered[ordered.length - 1].effective_date,
      serverTimestamp: new Date().toISOString(),
      points: ordered.map(r => ({
        date: r.effective_date,
        rate: r.mid_rate
      }))
    };
  }

  function getRate(currencyCode) {
    const stmt = db.prepare(`
      SELECT currency_code, currency_name, buy_rate, sell_rate, mid_rate, effective_date, last_retrieved_at
      FROM rates_cache
      WHERE currency_code = ?
    `);
    return stmt.get(currencyCode);
  }

  return {
    getLatestRates,
    getHistoricalRates,
    getRate
  };
}

module.exports = { createRateService };
