/**
 * Transaction Controller
 * Exposes authenticated, user-scoped transaction audit history.
 */
function createTransactionController(transactionService) {
  function getHistory(req, res) {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const page = urlObj.searchParams.get('page') || 1;
      const limit = urlObj.searchParams.get('limit') || 20;

      const data = transactionService.getHistoryByUser(req.user.id, page, limit);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Internal Server Error: ${err.message}` }));
    }
  }

  return { getHistory };
}

module.exports = { createTransactionController };
