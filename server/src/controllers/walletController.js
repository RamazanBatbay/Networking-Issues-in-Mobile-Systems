/**
 * Wallet Controller
 * Handles wallet balances queries (Read Path) and simulated funding (Write Path).
 */
function createWalletController(walletService) {
  function getBalances(req, res) {
    try {
      const data = walletService.getBalances(req.user.id);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Internal Server Error: ${err.message}` }));
    }
  }

  function fund(req, res) {
    try {
      const result = walletService.fundSimulatedWallet(
        req.user.id,
        req.validatedAmount,
        req.idempotencyKey,
        req.requestHash,
        req.url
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
    getBalances,
    fund
  };
}

module.exports = { createWalletController };

