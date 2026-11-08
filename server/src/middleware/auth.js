/**
 * Authentication Middleware
 * Validates JWT Bearer tokens and attaches authenticated user context to the request.
 */
const { verifyJwt } = require('../utils/crypto');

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
    req.user = userPayload;
    next();
  } catch (error) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      error: `Unauthorized: ${error.message}`
    }));
  }
}

module.exports = { authenticate };

