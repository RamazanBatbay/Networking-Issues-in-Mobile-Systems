/**
 * Trade Controller
 * Handles Buy and Sell currency trades, forwarding optional version stamps
 * and surfacing consistency/conflict errors cleanly.
 */
function createTradeController(tradeService) {
  function buy(req, res) {
    try {
      const { currency, amount } = req.tradeParams;
      const expectedVersion = req.body ? req.body.expectedVersion : undefined;
      const result = tradeService.executeBuy(
        req.user.id,
        currency,
        amount,
        req.idempotencyKey,
        req.requestHash,
        { expectedVersion }
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = err.status || 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: err.message,
        code: err.code || undefined
      }));
    }
  }

  function sell(req, res) {
    try {
      const { currency, amount } = req.tradeParams;
      const expectedVersion = req.body ? req.body.expectedVersion : undefined;
      const result = tradeService.executeSell(
        req.user.id,
        currency,
        amount,
        req.idempotencyKey,
        req.requestHash,
        { expectedVersion }
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = err.status || 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: err.message,
        code: err.code || undefined
      }));
    }
  }

  return {
    buy,
    sell
  };
}

module.exports = { createTradeController };
