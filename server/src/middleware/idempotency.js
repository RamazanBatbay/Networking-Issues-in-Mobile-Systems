/**
 * Idempotency Middleware
 * Intercepts data-changing requests with 'X-Idempotency-Key' header.
 * Enforces caller ownership of idempotency keys and replays stored authoritative responses on retries.
 */
const { hashPayload } = require('../utils/crypto');

function checkIdempotency(db) {
  return function (req, res, next) {
    const key = req.headers['x-idempotency-key'] || req.headers['X-Idempotency-Key'];

    if (!key) {
      res.statusCode = 428; // Precondition Required
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: 'Precondition Required: Data-changing operations mandate an X-Idempotency-Key header.'
      }));
      return;
    }

    const currentHash = hashPayload(req.body);

    // Query idempotency records
    const checkStmt = db.prepare(`
      SELECT key, user_id, request_path, request_hash, status_code, response_body, expires_at
      FROM idempotency_keys
      WHERE key = ?
    `);

    const existingRecord = checkStmt.get(key);

    if (existingRecord) {
      // Enforce caller ownership: prevent cross-user key replay or probing
      if (req.user && Number(existingRecord.user_id) !== Number(req.user.id)) {
        res.statusCode = 403; // Forbidden
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          error: 'Forbidden: Idempotency key belongs to another user account.'
        }));
        return;
      }

      // Check payload mismatch
      if (existingRecord.request_hash !== currentHash) {
        res.statusCode = 409; // Conflict
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          error: 'Conflict: Idempotency Key was previously executed with a different request payload.'
        }));
        return;
      }

      // Replay stored authoritative response directly
      res.statusCode = existingRecord.status_code;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('X-Idempotency-Replay', 'true');
      res.end(existingRecord.response_body);
      return;
    }

    // Attach key & helper to request for transactional recording
    req.idempotencyKey = key;
    req.requestHash = currentHash;

    next();
  };
}

module.exports = { checkIdempotency };
