/**
 * MobileApiClient
 * Programmatic HTTP client for mobile environment.
 * Complies with M1 Class Diagram: handles timeout (5.0s), idempotency keys, and error classification.
 */

class MobileApiClient {
  constructor(baseUrl = 'http://127.0.0.1:3000/api', timeoutMs = 5000) {
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
    this.authToken = null;
  }

  setAuthToken(token) {
    this.authToken = token;
  }

  async get(endpoint, options = {}) {
    return this._fetchWithTimeout(endpoint, {
      method: 'GET',
      ...options
    });
  }

  async postWithIdempotency(endpoint, payload, key = null, options = {}) {
    const idempotencyKey = key || this._generateUUID();
    const headers = {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': idempotencyKey,
      'X-Client-Timestamp': new Date().toISOString(),
      ...(options.headers || {})
    };

    return this._fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      ...options
    });
  }

  async _fetchWithTimeout(endpoint, options) {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers = {
      ...(options.headers || {})
    };

    if (this.authToken && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${this.authToken}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal
      });

      clearTimeout(timer);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = new Error(data.error || `HTTP ${response.status}`);
        error.status = response.status;
        error.isValidationError = response.status === 400 || response.status === 422 || response.status === 409;
        error.isAuthError = response.status === 401;
        error.data = data;
        throw error;
      }

      return data;
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        const timeoutErr = new Error(`Request Timeout: Server failed to respond within ${this.timeoutMs}ms.`);
        timeoutErr.isTimeout = true;
        timeoutErr.isNetworkError = true;
        throw timeoutErr;
      }

      if (!err.isValidationError && !err.isAuthError) {
        err.isNetworkError = true;
      }
      throw err;
    }
  }

  _generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}

module.exports = { MobileApiClient };
