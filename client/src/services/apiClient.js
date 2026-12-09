/**
 * MobileApiClient
 * Programmatic HTTP client for mobile environment.
 * Handles authentication, timeout (5.0s), idempotency keys, and error classification.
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

  clearAuthToken() {
    this.authToken = null;
  }

  async register({ email, password, fullName }) {
    return this._fetchWithTimeout('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, fullName })
    });
  }

  async login({ email, password }) {
    const data = await this._fetchWithTimeout('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (data && data.token) {
      this.setAuthToken(data.token);
    }
    return data;
  }

  async getProfile() {
    return this.get('/auth/me');
  }

  async getLatestRates({ refresh = false, simulateFailure = false, strictExternal = false } = {}) {
    const params = [];
    if (refresh) params.push('refresh=1');
    if (simulateFailure) params.push('simulateFailure=1');
    if (strictExternal) params.push('strictExternal=1');
    const qs = params.length ? `?${params.join('&')}` : '';
    return this.get(`/rates/latest${qs}`);
  }

  async getHistoricalRates(currency = 'EUR', days = 15, { simulateFailure = false, strictExternal = false } = {}) {
    const extra = [
      simulateFailure ? 'simulateFailure=1' : '',
      strictExternal ? 'strictExternal=1' : ''
    ].filter(Boolean).join('&');
    const suffix = extra ? `&${extra}` : '';
    return this.get(`/rates/history?currency=${encodeURIComponent(currency)}&days=${days}${suffix}`);
  }

  async getTransactionHistory(page = 1, limit = 20) {
    return this.get(`/transactions/history?page=${page}&limit=${limit}`);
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
        error.isValidationError = response.status === 400 || response.status === 422 || response.status === 409 || response.status === 428;
        error.isAuthError = response.status === 401 || response.status === 403;
        error.isForbiddenError = response.status === 403;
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
