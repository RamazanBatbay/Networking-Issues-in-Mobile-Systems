/**
 * Trade Controller
 * Handles Buy and Sell currency trades.
 */
function createTradeController(tradeService) {
  function buy(req, res) {
    try {
      const { currency, amount } = req.tradeParams;
      const result = tradeService.executeBuy(
        req.user.id,
        currency,
        amount,
        req.idempotencyKey,
        req.requestHash
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = err.status || 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  }

  function sell(req, res) {
    try {
      const { currency, amount } = req.tradeParams;
      const result = tradeService.executeSell(
        req.user.id,
        currency,
        amount,
        req.idempotencyKey,
        req.requestHash
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = err.status || 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  }

  return {
    buy,
    sell
  };
}

module.exports = { createTradeController };

