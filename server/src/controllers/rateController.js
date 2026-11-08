/**
 * Exchange Rate Controller (Complete Read Path)
 * Returns current rates with cache headers and freshness indicators.
 */
function createRateController(rateService) {
  function getLatest(req, res) {
    try {
      const data = rateService.getLatestRates();
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'public, max-age=900'); // 15-minute client freshness cue
      res.end(JSON.stringify(data));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Internal Server Error: ${err.message}` }));
    }
  }

  return { getLatest };
}

module.exports = { createRateController };

