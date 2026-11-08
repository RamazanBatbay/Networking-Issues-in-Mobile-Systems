/**
 * Validation Middleware & Helper
 * Checks user registration, login, funding, and trade payloads.
 * Returns interpretable errors for the client.
 */
const config = require('../config');

function validateRegister(req, res, next) {
  const { email, password, fullName } = req.body || {};

  if (!email || typeof email !== 'string' || !email.includes('@') || !email.includes('.')) {
    return sendValidationError(res, 'Valid email address is required.');
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    return sendValidationError(res, 'Password must be at least 8 characters long.');
  }

  if (!fullName || typeof fullName !== 'string' || fullName.trim().length === 0) {
    return sendValidationError(res, 'Full name is required.');
  }

  next();
}

function validateLogin(req, res, next) {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return sendValidationError(res, 'Both email and password are required.');
  }

  next();
}

function validateFund(req, res, next) {
  const { amountPln } = req.body || {};
  const num = parseFloat(amountPln);

  if (isNaN(num) || num <= 0) {
    return sendValidationError(res, 'Funding amount must be a positive number greater than 0.');
  }

  if (num > 1000000) {
    return sendValidationError(res, 'Simulated funding amount cannot exceed 1,000,000 PLN per request.');
  }

  req.validatedAmount = num;
  next();
}

function validateTrade(req, res, next) {
  const { targetCurrency, targetAmount, sourceCurrency, sourceAmount } = req.body || {};
  const isBuy = Boolean(targetCurrency);

  if (isBuy) {
    if (!config.supportedCurrencies.includes(targetCurrency) || targetCurrency === config.baseCurrency) {
      return sendValidationError(res, `Target currency must be one of: ${config.supportedCurrencies.filter(c => c !== 'PLN').join(', ')}.`);
    }
    const num = parseFloat(targetAmount);
    if (isNaN(num) || num <= 0) {
      return sendValidationError(res, 'Target amount must be a positive number.');
    }
    req.tradeParams = { type: 'BUY', currency: targetCurrency, amount: num };
  } else {
    if (!config.supportedCurrencies.includes(sourceCurrency) || sourceCurrency === config.baseCurrency) {
      return sendValidationError(res, `Source currency must be one of: ${config.supportedCurrencies.filter(c => c !== 'PLN').join(', ')}.`);
    }
    const num = parseFloat(sourceAmount);
    if (isNaN(num) || num <= 0) {
      return sendValidationError(res, 'Source amount must be a positive number.');
    }
    req.tradeParams = { type: 'SELL', currency: sourceCurrency, amount: num };
  }

  next();
}

function sendValidationError(res, message) {
  res.statusCode = 400; // Bad Request
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ error: `Validation Error: ${message}` }));
}

module.exports = {
  validateRegister,
  validateLogin,
  validateFund,
  validateTrade
};

