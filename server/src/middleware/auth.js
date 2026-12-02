/**
 * Authentication & Authorisation Middleware
 * Validates JWT Bearer tokens, verifies active user record in DB,
 * and enforces strict resource ownership independently of client UI controls.
 */
const { verifyJwt } = require('../utils/crypto');

function createAuthMiddleware(db) {
  function authenticate(req, res, next) {
    const authHeader = req.headers['authorization'] || req.headers['Authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: 'Unauthorized: Missing or malformed Authorization header with Bearer token.'
      }));
      return;
    }

    const token = authHeader.substring(7).trim();

    try {
      const userPayload = verifyJwt(token);

      // Verify caller exists in authoritative database when db is provided
      if (db) {
        const userRow = db.prepare('SELECT id, email, full_name FROM users WHERE id = ?').get(userPayload.id);
        if (!userRow) {
          res.statusCode = 401;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            error: 'Unauthorized: Account associated with token no longer exists.'
          }));
          return;
        }
        req.user = {
          id: userRow.id,
          email: userRow.email,
          fullName: userRow.full_name
        };
      } else {
        req.user = userPayload;
      }

      next();
    } catch (error) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: `Unauthorized: ${error.message}`
      }));
    }
  }

  /**
   * Ownership / Authorisation Guard
   * Rejects any request attempting to specify or target a different userId
   * via URL path, query string, or JSON body (anti-IDOR enforcement).
   */
  function authorizeOwner(req, res, next) {
    if (!req.user || !req.user.id) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Unauthorized: Caller identity not established.' }));
      return;
    }

    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const queryUserId = urlObj.searchParams.get('userId');
    const bodyUserId = req.body && req.body.userId !== undefined ? req.body.userId : null;
    const paramUserId = req.params && req.params.userId !== undefined ? req.params.userId : null;

    const requestedIds = [queryUserId, bodyUserId, paramUserId].filter(v => v !== null && v !== undefined && v !== '');

    for (const rawId of requestedIds) {
      const parsedId = Number(rawId);
      if (Number.isNaN(parsedId) || parsedId !== Number(req.user.id)) {
        res.statusCode = 403;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          error: 'Forbidden: You are not authorised to access or modify another user\'s records.'
        }));
        return;
      }
    }

    next();
  }

  return {
    authenticate,
    authorizeOwner
  };
}

// Backward-compatible default export if invoked without db
const defaultMiddleware = createAuthMiddleware(null);

module.exports = {
  createAuthMiddleware,
  authenticate: defaultMiddleware.authenticate,
  authorizeOwner: defaultMiddleware.authorizeOwner
};
