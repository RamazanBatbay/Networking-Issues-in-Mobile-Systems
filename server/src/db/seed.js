/**
 * Database Seed Script
 * Populates initial simulated exchange rates (EUR, USD, GBP, CHF)
 * and a default test user account with simulated PLN wallet funds.
 */
const { getDatabase } = require('./database');
const { hashPassword } = require('../utils/crypto');

function seedDatabase(db = getDatabase()) {
  console.log('[Seed] Seeding database with initial rates and test user...');

  // 1. Seed Initial Rates Cache
  const insertRate = db.prepare(`
    INSERT INTO rates_cache (currency_code, currency_name, buy_rate, sell_rate, mid_rate, source, last_retrieved_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(currency_code) DO UPDATE SET
      buy_rate = excluded.buy_rate,
      sell_rate = excluded.sell_rate,
      mid_rate = excluded.mid_rate,
      last_retrieved_at = datetime('now');
  `);

  const initialRates = [
    { code: 'EUR', name: 'Euro', buy: 4.3120, sell: 4.3990, mid: 4.3555 },
    { code: 'USD', name: 'US Dollar', buy: 3.9850, sell: 4.0650, mid: 4.0250 },
    { code: 'GBP', name: 'British Pound', buy: 5.1200, sell: 5.2230, mid: 5.1715 },
    { code: 'CHF', name: 'Swiss Franc', buy: 4.5800, sell: 4.6720, mid: 4.6260 }
  ];

  for (const r of initialRates) {
    insertRate.run(r.code, r.name, r.buy, r.sell, r.mid, 'NBP_TABLE_A_C_SIMULATED');
  }
  console.log(`[Seed] Seeded ${initialRates.length} exchange rates.`);

  // 2. Seed Default Test User (student@vizja.pl / Password123!)
  const checkUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const existingUser = checkUser.get('student@vizja.pl');

  let userId;
  if (!existingUser) {
    const insertUser = db.prepare(`
      INSERT INTO users (email, password_hash, full_name)
      VALUES (?, ?, ?)
    `);
    const passwordHash = hashPassword('Password123!');
    const userResult = insertUser.run('student@vizja.pl', passwordHash, 'Test Student');
    userId = userResult.lastInsertRowid;
    console.log(`[Seed] Created test user: student@vizja.pl (ID: ${userId})`);

    // 3. Initialize Wallets for test user
    const insertWallet = db.prepare(`
      INSERT INTO wallets (user_id, currency_code, balance)
      VALUES (?, ?, ?)
    `);

    insertWallet.run(userId, 'PLN', 1000.00); // 1,000 PLN simulated initial balance
    insertWallet.run(userId, 'EUR', 0.00);
    insertWallet.run(userId, 'USD', 0.00);
    insertWallet.run(userId, 'GBP', 0.00);
    insertWallet.run(userId, 'CHF', 0.00);
    console.log('[Seed] Initialized multi-currency wallets for test user.');
  } else {
    userId = existingUser.id;
    console.log(`[Seed] Test user student@vizja.pl already exists (ID: ${userId}).`);
  }

  return { seeded: true, userId };
}

if (require.main === module) {
  seedDatabase();
}

module.exports = { seedDatabase };

