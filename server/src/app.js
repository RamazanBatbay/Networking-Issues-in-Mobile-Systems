/**
 * Application Entry Point
 * Initializes Database, Seeds initial exchange rates, mounts router, and listens on port.
 */
const http = require('node:http');
const config = require('./config');
const { getDatabase } = require('./db/database');
const { seedDatabase } = require('./db/seed');

// Middleware
const { authenticate } = require('./middleware/auth');
const { checkIdempotency } = require('./middleware/idempotency');
const validator = require('./middleware/validator');

// Services
const { createRateService } = require('./services/rateService');
const { createWalletService } = require('./services/walletService');
const { createTradeService } = require('./services/tradeService');

// Controllers
const { createAuthController } = require('./controllers/authController');
const { createRateController } = require('./controllers/rateController');
const { createWalletController } = require('./controllers/walletController');
const { createTradeController } = require('./controllers/tradeController');

// Router
const { createRouter } = require('./router');

function createServer(dbPath = config.dbPath) {
  const db = getDatabase(dbPath);

  // Auto-seed initial test rates and user
  seedDatabase(db);

  // Instantiate services
  const rateService = createRateService(db);
  const walletService = createWalletService(db);
  const tradeService = createTradeService(db);

  // Instantiate controllers
  const authController = createAuthController(db);
  const rateController = createRateController(rateService);
  const walletController = createWalletController(walletService);
  const tradeController = createTradeController(tradeService);

  // Instantiate router
  const router = createRouter({
    authController,
    rateController,
    walletController,
    tradeController,
    authMiddleware: { authenticate },
    idempotencyMiddleware: checkIdempotency(db),
    validator
  });

  const server = http.createServer(router);
  return { server, db };
}

// Start standalone server when run directly
if (require.main === module) {
  const { server } = createServer();
  server.listen(config.port, config.host, () => {
    console.log(`====================================================`);
    console.log(`🚀 Currency Exchange Backend Service Running!`);
    console.log(`📡 URL: http://${config.host}:${config.port}`);
    console.log(`🗄️ Database: ${config.dbPath}`);
    console.log(`⏰ Started At: ${new Date().toISOString()}`);
    console.log(`====================================================`);
  });
}

module.exports = { createServer };

