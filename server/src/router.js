/**
 * HTTP Router & Dispatcher Module
 * Built with node:http for zero external dependency execution.
 * Implements CORS, JSON parsing, middleware pipeline, and route dispatching.
 */
function createRouter({ authController, rateController, walletController, tradeController, authMiddleware, idempotencyMiddleware, validator }) {
  return function handleRequest(req, res) {
    // 1. CORS Headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Idempotency-Key, X-Client-Timestamp');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    // 2. Parse URL path
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const method = req.method;

    // 3. Collect request body for POST/PUT
    let rawBody = '';
    req.on('data', chunk => {
      rawBody += chunk;
      if (rawBody.length > 1e6) { // 1MB limit
        res.statusCode = 413;
        res.end(JSON.stringify({ error: 'Payload Too Large' }));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (rawBody) {
        try {
          req.body = JSON.parse(rawBody);
        } catch (e) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Malformed JSON payload.' }));
          return;
        }
      } else {
        req.body = {};
      }

      // 4. Route Dispatch Table
      try {
        // Health Check
        if (method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            status: 'HEALTHY',
            service: 'Mobile Currency Exchange Backend',
            timestamp: new Date().toISOString()
          }));
          return;
        }

        // --- AUTH ROUTES ---
        if (method === 'POST' && pathname === '/api/auth/register') {
          return validator.validateRegister(req, res, () => {
            authController.register(req, res);
          });
        }

        if (method === 'POST' && pathname === '/api/auth/login') {
          return validator.validateLogin(req, res, () => {
            authController.login(req, res);
          });
        }

        // --- RATES ROUTES (READ PATH) ---
        if (method === 'GET' && pathname === '/api/rates/latest') {
          return rateController.getLatest(req, res);
        }

        // --- WALLET ROUTES (READ & WRITE PATHS) ---
        if (method === 'GET' && pathname === '/api/wallet/balances') {
          return authMiddleware.authenticate(req, res, () => {
            walletController.getBalances(req, res);
          });
        }

        if (method === 'POST' && pathname === '/api/wallet/fund') {
          return authMiddleware.authenticate(req, res, () => {
            idempotencyMiddleware(req, res, () => {
              validator.validateFund(req, res, () => {
                walletController.fund(req, res);
              });
            });
          });
        }

        // --- TRADE ROUTES (WRITE PATHS) ---
        if (method === 'POST' && pathname === '/api/trade/buy') {
          return authMiddleware.authenticate(req, res, () => {
            idempotencyMiddleware(req, res, () => {
              validator.validateTrade(req, res, () => {
                tradeController.buy(req, res);
              });
            });
          });
        }

        if (method === 'POST' && pathname === '/api/trade/sell') {
          return authMiddleware.authenticate(req, res, () => {
            idempotencyMiddleware(req, res, () => {
              validator.validateTrade(req, res, () => {
                tradeController.sell(req, res);
              });
            });
          });
        }

        // 404 Route Not Found
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          error: `Not Found: Route '${method} ${pathname}' does not exist on this server.`
        }));

      } catch (err) {
        console.error('[Router Error]', err);
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: `Internal Server Error: ${err.message}` }));
      }
    });
  };
}

module.exports = { createRouter };

