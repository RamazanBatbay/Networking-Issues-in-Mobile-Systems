/**
 * Auth Controller
 * Handles user registration and JWT login.
 */
const { hashPassword, verifyPassword, signJwt } = require('../utils/crypto');

function createAuthController(db) {
  function register(req, res) {
    const { email, password, fullName } = req.body;

    // Check existing email
    const checkStmt = db.prepare('SELECT id FROM users WHERE email = ?');
    const existing = checkStmt.get(email.toLowerCase().trim());

    if (existing) {
      res.statusCode = 409; // Conflict
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Conflict: Email address is already registered.' }));
      return;
    }

    const passwordHash = hashPassword(password);
    const insertUser = db.prepare(`
      INSERT INTO users (email, password_hash, full_name)
      VALUES (?, ?, ?)
    `);

    try {
      const userRes = insertUser.run(email.toLowerCase().trim(), passwordHash, fullName.trim());
      const userId = userRes.lastInsertRowid;

      // Initialize wallets for supported currencies (0.00 balance)
      const insertWallet = db.prepare(`
        INSERT INTO wallets (user_id, currency_code, balance)
        VALUES (?, ?, 0.00)
      `);
      for (const code of ['PLN', 'EUR', 'USD', 'GBP', 'CHF']) {
        insertWallet.run(userId, code);
      }

      res.statusCode = 201; // Created
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        userId,
        email: email.toLowerCase().trim(),
        fullName: fullName.trim(),
        createdAt: new Date().toISOString()
      }));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Internal Server Error: ${err.message}` }));
    }
  }

  function login(req, res) {
    const { email, password } = req.body;

    const findStmt = db.prepare(`
      SELECT id, email, password_hash, full_name
      FROM users
      WHERE email = ?
    `);
    const user = findStmt.get(email.toLowerCase().trim());

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.statusCode = 401; // Unauthorized
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Unauthorized: Invalid email or password.' }));
      return;
    }

    const token = signJwt({
      id: user.id,
      email: user.email,
      fullName: user.full_name
    });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      token,
      expiresIn: 86400,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name
      }
    }));
  }

  function me(req, res) {
    const findStmt = db.prepare(`
      SELECT id, email, full_name, created_at
      FROM users
      WHERE id = ?
    `);
    const user = findStmt.get(req.user.id);

    if (!user) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Not Found: User account does not exist.' }));
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      createdAt: user.created_at
    }));
  }

  return {
    register,
    login,
    me
  };
}

module.exports = { createAuthController };

