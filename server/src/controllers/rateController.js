/**
 * Exchange Rate Controller (Current & Historical NBP Rates)
 * Exposes live/cached rates and historical series, explicitly surfacing external NBP failures.
 */
function createRateController(rateService) {
  async function getLatest(req, res) {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const forceRefresh = urlObj.searchParams.get('refresh') === '1';
      const simulateFailure = urlObj.searchParams.get('simulateFailure') === '1'
        || req.headers['x-simulate-nbp-failure'] === 'true';
      const strictExternal = urlObj.searchParams.get('strictExternal') === '1';

      const data = await rateService.getLatestRates({
        forceRefresh,
        simulateFailure,
        strictExternal
      });

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', data.isCachedFallback ? 'no-cache' : 'public, max-age=900');
      res.end(JSON.stringify(data));
    } catch (err) {
      res.statusCode = err.status || 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: err.message,
        code: err.code || 'RATE_FETCH_ERROR',
        externalSourceStatus: err.externalSourceStatus || 'NBP_UNAVAILABLE',
        fallbackAvailable: Boolean(err.fallbackAvailable)
      }));
    }
  }

  async function getHistory(req, res) {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const currency = urlObj.searchParams.get('currency') || 'EUR';
      const days = urlObj.searchParams.get('days') || '15';
      const forceRefresh = urlObj.searchParams.get('refresh') === '1';
      const simulateFailure = urlObj.searchParams.get('simulateFailure') === '1'
        || req.headers['x-simulate-nbp-failure'] === 'true';
      const strictExternal = urlObj.searchParams.get('strictExternal') === '1';

      const data = await rateService.getHistoricalRates(currency, days, {
        forceRefresh,
        simulateFailure,
        strictExternal
      });

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    } catch (err) {
      res.statusCode = err.status || 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: err.message,
        code: err.code || 'HISTORY_FETCH_ERROR',
        externalSourceStatus: err.externalSourceStatus || 'NBP_UNAVAILABLE',
        fallbackAvailable: Boolean(err.fallbackAvailable)
      }));
    }
  }

  return {
    getLatest,
    getHistory
  };
}

module.exports = { createRateController };
