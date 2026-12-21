/**
 * Mobile Currency Exchange Client Application
 * Connects to the authoritative web service backend over HTTP/HTTPS.
 * Implements registration, login, session persistence, user-scoped wallets & history,
 * offline signed-in read-only views (never inventing operations), and error classification.
 */

const API_BASE = window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1')
  ? `${window.location.origin}/api`
  : 'http://127.0.0.1:3000/api';

const STORAGE_KEY = 'nbp_exchange_client_state_v1';

// Application State
const state = {
  token: null,
  user: null,
  authMode: 'login', // 'login' | 'register'
  networkState: 'online', // 'online' | 'slow' | 'offline'
  simulateNbpFailure: false,
  currentTab: 'rates',
  rates: [],
  ratesCachedAt: null,
  tradeType: 'BUY', // 'BUY' | 'SELL'
  wallets: [],
  portfolioTotal: 0.0,
  balancesCachedAt: null,
  transactions: [],
  txCachedAt: null,
  lastAction: null
};

// ============================================================================
// 0. LOCAL PERSISTENCE (SIGNED-IN VIEW ACROSS OFFLINE / RELOADS)
// ============================================================================

function saveLocalCache() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      token: state.token,
      user: state.user,
      rates: state.rates,
      ratesCachedAt: state.ratesCachedAt,
      wallets: state.wallets,
      portfolioTotal: state.portfolioTotal,
      balancesCachedAt: state.balancesCachedAt,
      transactions: state.transactions,
      txCachedAt: state.txCachedAt
    }));
  } catch (e) {
    console.warn('Local cache save skipped:', e.message);
  }
}

function loadLocalCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    state.token = saved.token || null;
    state.user = saved.user || null;
    state.rates = Array.isArray(saved.rates) ? saved.rates : [];
    state.ratesCachedAt = saved.ratesCachedAt || null;
    state.wallets = Array.isArray(saved.wallets) ? saved.wallets : [];
    state.portfolioTotal = saved.portfolioTotal || 0;
    state.balancesCachedAt = saved.balancesCachedAt || null;
    state.transactions = Array.isArray(saved.transactions) ? saved.transactions : [];
    state.txCachedAt = saved.txCachedAt || null;
  } catch (e) {
    console.warn('Local cache load skipped:', e.message);
  }
}

// ============================================================================
// 1. NETWORK SIMULATION & HTTP CLIENT LAYER
// ============================================================================

function setNetworkState(netState) {
  state.networkState = netState;
  document.querySelectorAll('.sim-btn').forEach(b => b.classList.remove('active'));

  const netIndicator = document.getElementById('networkTypeIndicator');
  const banner = document.getElementById('networkBanner');

  if (netState === 'online') {
    document.getElementById('btnNetOnline').classList.add('active');
    netIndicator.textContent = '4G';
    banner.classList.add('hidden');
  } else if (netState === 'slow') {
    document.getElementById('btnNetSlow').classList.add('active');
    netIndicator.textContent = '3G ⏳';
    banner.classList.add('hidden');
  } else if (netState === 'offline') {
    document.getElementById('btnNetOffline').classList.add('active');
    netIndicator.textContent = 'Offline ✕';
    showNetworkError('Network Connection Severed: Offline read-only mode active.');
  }

  updateAuthUI();
}

function toggleNbpOutage() {
  state.simulateNbpFailure = !state.simulateNbpFailure;
  const btn = document.getElementById('btnNbpToggle');
  if (state.simulateNbpFailure) {
    btn.textContent = '🌐 NBP: Down';
    btn.classList.add('sim-btn-danger');
  } else {
    btn.textContent = '🌐 NBP: OK';
    btn.classList.remove('sim-btn-danger');
  }
  loadRates(true);
  loadRateHistory();
}

function showNetworkError(message) {
  const banner = document.getElementById('networkBanner');
  document.getElementById('networkBannerText').textContent = message;
  banner.classList.remove('hidden');
}

function hideNetworkError() {
  document.getElementById('networkBanner').classList.add('hidden');
}

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Robust HTTP client that respects the simulated wireless segment:
 * - Blocks requests when offline without inventing outcomes
 * - Simulates 3.0s cellular latency under 'slow'
 * - Injects X-Idempotency-Key and Bearer JWT
 * - Distinguishes Auth Failure (401/403), Validation Failure (400/409/422), and Network Failure
 */
async function apiRequest(endpoint, method = 'GET', body = null, requireIdempotency = false) {
  state.lastAction = { endpoint, method, body, requireIdempotency };

  if (state.networkState === 'offline') {
    showNetworkError('Network Unavailable: Server confirmation impossible while offline.');
    const err = new Error('NETWORK_UNAVAILABLE');
    err.isNetworkError = true;
    throw err;
  }

  if (state.networkState === 'slow') {
    await new Promise(resolve => setTimeout(resolve, 3000));
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-Client-Timestamp': new Date().toISOString()
  };

  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }

  if (requireIdempotency) {
    headers['X-Idempotency-Key'] = generateUUID();
  }

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null
    });

    hideNetworkError();
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const err = new Error(data.error || `HTTP Error ${res.status}`);
      err.status = res.status;
      err.isAuthError = res.status === 401 || res.status === 403;
      err.isValidationError = res.status === 400 || res.status === 409 || res.status === 422 || res.status === 428;
      err.data = data;

      // If token expired/invalid on protected route, clear invalid token
      if (res.status === 401 && !endpoint.startsWith('/auth/')) {
        handleSessionExpired(err.message);
      }
      throw err;
    }

    return data;
  } catch (err) {
    // Only a thrown fetch (no HTTP status) means the server was unreachable; 5xx replies are server answers
    if (err.status === undefined) {
      showNetworkError('Network Connection Failure: Unable to reach server. Please check your link.');
      err.isNetworkError = true;
    }
    throw err;
  }
}

function retryLastAction() {
  hideNetworkError();
  if (state.networkState === 'offline') {
    setNetworkState('online');
  }
  if (state.lastAction) {
    if (state.lastAction.endpoint.includes('/rates')) {
      loadRates();
    } else if (state.lastAction.endpoint.includes('/wallet/balances')) {
      loadBalances();
    } else if (state.lastAction.endpoint.includes('/transactions/history')) {
      loadHistory();
    }
  }
}

// ============================================================================
// 2. AUTHENTICATION & AUTHORISATION UI FLOW (LOGIN, REGISTER, LOGOUT)
// ============================================================================

function updateAuthUI() {
  const isSignedIn = Boolean(state.token && state.user);
  const isOffline = state.networkState === 'offline';

  const emailEl = document.getElementById('headerUserEmail');
  const btnLogout = document.getElementById('btnLogout');
  const btnOpenAuth = document.getElementById('btnOpenAuth');
  const headerBal = document.getElementById('headerBalancePln');

  if (isSignedIn) {
    emailEl.textContent = `${state.user.fullName || state.user.email} (${state.user.email})`;
    btnLogout.classList.remove('hidden');
    btnOpenAuth.classList.add('hidden');
  } else {
    emailEl.textContent = 'Not signed in (Guest)';
    btnLogout.classList.add('hidden');
    btnOpenAuth.classList.remove('hidden');
    headerBal.textContent = '--.-- zł';
  }

  // Gate protected tabs when unauthenticated
  document.getElementById('tradeAuthGate').classList.toggle('hidden', isSignedIn);
  document.getElementById('tradeProtectedContent').classList.toggle('hidden', !isSignedIn);

  document.getElementById('walletAuthGate').classList.toggle('hidden', isSignedIn);
  document.getElementById('walletProtectedContent').classList.toggle('hidden', !isSignedIn);
  document.getElementById('btnOpenFund').classList.toggle('hidden', !isSignedIn);

  document.getElementById('historyAuthGate').classList.toggle('hidden', isSignedIn);
  document.getElementById('historyProtectedContent').classList.toggle('hidden', !isSignedIn);

  // Signed-in view during connection loss: preserve read-only views, block writes cleanly
  const tradeOfflineNotice = document.getElementById('tradeOfflineNotice');
  if (isSignedIn && isOffline) {
    tradeOfflineNotice.classList.remove('hidden');
    document.getElementById('tradeOfflineUser').textContent = state.user.email;
  } else {
    tradeOfflineNotice.classList.add('hidden');
  }

  const btnSubmitTrade = document.getElementById('btnSubmitTrade');
  const btnOpenFund = document.getElementById('btnOpenFund');
  if (btnSubmitTrade) {
    btnSubmitTrade.disabled = isOffline;
    if (isOffline) {
      document.getElementById('btnSubmitText').textContent = 'Offline — Trading Blocked';
    } else {
      updateTradeEstimate();
    }
  }
  if (btnOpenFund && isSignedIn) {
    btnOpenFund.disabled = isOffline;
    btnOpenFund.style.opacity = isOffline ? '0.5' : '1';
  }

  // Render cached balances/history if offline while signed in
  if (isSignedIn && state.wallets.length > 0) {
    renderCachedWalletView();
  }
  if (isSignedIn && state.transactions.length >= 0) {
    renderHistory(state.transactions, isOffline);
  }
}

function openAuthModal(mode = 'login') {
  setAuthMode(mode);
  document.getElementById('authErrorBox').classList.add('hidden');
  document.getElementById('modalAuth').classList.remove('hidden');
}

function closeAuthModal() {
  document.getElementById('modalAuth').classList.add('hidden');
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.getElementById('btnAuthModeLogin').classList.toggle('active', mode === 'login');
  document.getElementById('btnAuthModeRegister').classList.toggle('active', mode === 'register');

  const isReg = mode === 'register';
  document.getElementById('groupFullName').classList.toggle('hidden', !isReg);
  document.getElementById('btnFillDemo').classList.toggle('hidden', isReg);
  document.getElementById('authModalTitle').textContent = isReg ? 'Create Account' : 'Sign In';
  document.getElementById('authModalDesc').textContent = isReg
    ? 'Register a new account with isolated multi-currency wallets.'
    : 'Access your personal currency wallets and transaction ledger.';
  document.getElementById('btnAuthText').textContent = isReg ? 'Register & Sign In' : 'Sign In';
  document.getElementById('authErrorBox').classList.add('hidden');
}

function fillDemoCredentials() {
  document.getElementById('inputAuthEmail').value = 'student@vizja.pl';
  document.getElementById('inputAuthPassword').value = 'Password123!';
}

async function submitAuthForm() {
  const errBox = document.getElementById('authErrorBox');
  const errMsg = document.getElementById('authErrorMsg');
  const submitBtn = document.getElementById('btnSubmitAuth');
  const spinner = document.getElementById('authSpinner');
  const btnText = document.getElementById('btnAuthText');

  errBox.classList.add('hidden');

  const email = document.getElementById('inputAuthEmail').value.trim();
  const password = document.getElementById('inputAuthPassword').value;
  const fullName = document.getElementById('inputAuthFullName').value.trim();

  if (!email || !password || (state.authMode === 'register' && !fullName)) {
    errBox.classList.remove('hidden');
    errMsg.textContent = 'Please complete all required fields.';
    return;
  }

  submitBtn.disabled = true;
  spinner.classList.remove('hidden');
  btnText.textContent = state.authMode === 'register' ? 'Registering...' : 'Signing In...';

  try {
    if (state.authMode === 'register') {
      await apiRequest('/auth/register', 'POST', { email, password, fullName });
    }

    const loginData = await apiRequest('/auth/login', 'POST', { email, password });
    state.token = loginData.token;
    state.user = loginData.user;
    state.wallets = [];
    state.transactions = [];
    saveLocalCache();

    closeAuthModal();
    updateAuthUI();

    await Promise.all([loadBalances(), loadHistory()]);
  } catch (err) {
    errBox.classList.remove('hidden');
    errMsg.textContent = err.isNetworkError
      ? 'Cannot sign in while offline or unreachable. Connect to authenticate.'
      : err.message;
  } finally {
    submitBtn.disabled = false;
    spinner.classList.add('hidden');
    btnText.textContent = state.authMode === 'register' ? 'Register & Sign In' : 'Sign In';
  }
}

function handleSessionExpired(reason) {
  state.token = null;
  state.user = null;
  state.wallets = [];
  state.transactions = [];
  saveLocalCache();
  updateAuthUI();
  openAuthModal('login');
  const errBox = document.getElementById('authErrorBox');
  document.getElementById('authErrorMsg').textContent = reason || 'Session expired. Please sign in again.';
  errBox.classList.remove('hidden');
}

function logout() {
  state.token = null;
  state.user = null;
  state.wallets = [];
  state.transactions = [];
  state.portfolioTotal = 0;
  state.balancesCachedAt = null;
  state.txCachedAt = null;
  saveLocalCache();
  updateAuthUI();
}

function toggleNbpOutage() {
  state.simulateNbpFailure = !state.simulateNbpFailure;
  const btn = document.getElementById('btnNbpToggle');
  if (state.simulateNbpFailure) {
    btn.textContent = '🌐 NBP: Down';
    btn.classList.add('sim-btn-danger');
  } else {
    btn.textContent = '🌐 NBP: OK';
    btn.classList.remove('sim-btn-danger');
  }
  loadRates(true);
  loadRateHistory();
}

async function verifySignedInSessionOnStartup() {
  if (!state.token || state.networkState === 'offline') return;
  try {
    const profile = await apiRequest('/auth/me', 'GET');
    state.user = profile;
    saveLocalCache();
  } catch (err) {
    // Keep cached signed-in view if network is unreachable; only clear on 401
    if (!err.isNetworkError && err.status === 401) {
      logout();
    }
  }
}

// ============================================================================
// 3. REPRESENTATIVE READ PATH: LOAD EXCHANGE RATES
// ============================================================================

async function loadRates(forceRefresh = false) {
  const spinner = document.getElementById('ratesSpinner');
  const cue = document.getElementById('ratesFreshnessCue');
  const nbpBanner = document.getElementById('nbpFailureBanner');
  const nbpTitle = document.getElementById('nbpFailureTitle');
  const nbpMsg = document.getElementById('nbpFailureMessage');

  spinner.classList.remove('hidden');
  cue.textContent = 'Updating rates from NBP service...';
  nbpBanner.classList.add('hidden');

  const queryParams = [];
  if (forceRefresh) queryParams.push('refresh=1');
  if (state.simulateNbpFailure) {
    queryParams.push('simulateFailure=1');
    // Request strict failure if toggled explicitly so external-data failure is shown clearly
    queryParams.push('strictExternal=1');
  }
  const qs = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';

  try {
    const data = await apiRequest(`/rates/latest${qs}`, 'GET');
    state.rates = data.rates || [];
    state.ratesCachedAt = new Date().toISOString();
    saveLocalCache();

    renderRates();

    if (data.isCachedFallback) {
      nbpBanner.classList.remove('hidden');
      nbpBanner.classList.remove('alert-error');
      nbpBanner.classList.add('alert-warn');
      nbpTitle.textContent = data.externalError ? 'External NBP API Unavailable' : 'Using Test Substitute / Cached Rates';
      nbpMsg.textContent = `${data.source}. Last retrieved: ${new Date(data.ratesPublishedAt).toLocaleString()}.`;
      cue.textContent = `⚠️ Fallback Rates • Retrieved ${new Date(data.ratesPublishedAt).toLocaleTimeString()}`;
    } else {
      cue.textContent = `Live NBP Rates (${data.effectiveDate || 'Today'}) • Updated ${new Date(state.ratesCachedAt).toLocaleTimeString()}`;
    }
  } catch (err) {
    if (err.status === 503) {
      nbpBanner.classList.remove('hidden');
      nbpBanner.classList.remove('alert-warn');
      nbpBanner.classList.add('alert-error');
      nbpTitle.textContent = 'External NBP API Failure (HTTP 503)';
      nbpMsg.textContent = `${err.message} Displaying last locally cached rates if available.`;
      cue.textContent = '⛔ External NBP API Unreachable (503)';
      if (state.rates.length > 0) renderRates();
    } else if (err.isNetworkError && state.rates.length > 0) {
      renderRates();
      const cachedLabel = state.ratesCachedAt ? new Date(state.ratesCachedAt).toLocaleTimeString() : 'earlier';
      cue.textContent = `⚠️ Offline — Showing rates cached at ${cachedLabel}`;
    } else if (err.isNetworkError) {
      cue.textContent = '⚠️ Offline — No cached rates stored yet.';
    } else {
      cue.textContent = `Error: ${err.message}`;
    }
  } finally {
    spinner.classList.add('hidden');
  }
}

async function loadRateHistory() {
  const currency = document.getElementById('selectHistoryCurrency').value;
  const days = document.getElementById('selectHistoryDays').value;
  const cue = document.getElementById('historyChartCue');
  const container = document.getElementById('historyChartContainer');
  const stats = document.getElementById('historyChartStats');

  cue.textContent = `Loading ${days}-day ${currency} trend...`;

  const qs = state.simulateNbpFailure ? '&simulateFailure=1&strictExternal=1' : '';

  try {
    const data = await apiRequest(`/rates/history?currency=${currency}&days=${days}${qs}`, 'GET');
    renderHistoryChart(data.points || [], currency);
    cue.textContent = data.isCachedFallback
      ? `⚠️ Cached/Substitute ${currency} (${data.startDate} → ${data.endDate})`
      : `Live NBP ${currency} (${data.startDate} → ${data.endDate})`;
  } catch (err) {
    if (err.status === 503) {
      cue.textContent = '⛔ External NBP Historical Data Unavailable (503)';
      container.innerHTML = `<span style="color:#991b1b; font-size:8pt; font-weight:600;">External NBP API failed for ${currency} history.</span>`;
      stats.innerHTML = '';
    } else if (err.isNetworkError) {
      cue.textContent = '⚠️ Offline — Cannot fetch historical trend';
    } else {
      cue.textContent = `Error: ${err.message}`;
    }
  }
}

function renderHistoryChart(points, currency) {
  const container = document.getElementById('historyChartContainer');
  const stats = document.getElementById('historyChartStats');

  if (!points || points.length === 0) {
    container.innerHTML = '<span style="color:#64748b; font-size:8pt;">No historical points available.</span>';
    stats.innerHTML = '';
    return;
  }

  const rates = points.map(p => p.rate);
  const minVal = Math.min(...rates);
  const maxVal = Math.max(...rates);
  const latest = rates[rates.length - 1];
  const range = maxVal - minVal || 0.01;

  const width = 320;
  const height = 78;
  const pad = 8;

  const coords = points.map((pt, idx) => {
    const x = points.length === 1 ? width / 2 : pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((pt.rate - minVal) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" style="width:100%; height:100%;">
      <polyline fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${coords}" />
    </svg>
  `;

  stats.innerHTML = `
    <span>Min: ${minVal.toFixed(4)}</span>
    <span>Latest ${currency}: <strong>${latest.toFixed(4)}</strong></span>
    <span>Max: ${maxVal.toFixed(4)}</span>
  `;
}

function renderRates() {
  const list = document.getElementById('ratesList');
  list.innerHTML = '';

  const flags = { EUR: '🇪🇺', USD: '🇺🇸', GBP: '🇬🇧', CHF: '🇨🇭' };

  for (const r of state.rates) {
    const card = document.createElement('div');
    card.className = 'rate-card';
    card.onclick = () => {
      document.getElementById('selectTradeCurrency').value = r.code;
      switchTab('trade');
      updateTradeEstimate();
    };

    card.innerHTML = `
      <div class="curr-info">
        <span class="curr-flag">${flags[r.code] || '🌐'}</span>
        <div>
          <span class="curr-code">${r.code}</span>
          <span class="curr-name">${r.currency}</span>
        </div>
      </div>
      <div class="rate-nums">
        <div class="rate-mid">${r.midRate.toFixed(4)} PLN</div>
        <div class="rate-spread">Buy: ${r.buyRate.toFixed(4)} | Sell: ${r.sellRate.toFixed(4)}</div>
      </div>
    `;
    list.appendChild(card);
  }
  updateTradeEstimate();
}

// ============================================================================
// 4. REPRESENTATIVE WRITE PATH: CURRENCY TRADE (BUY / SELL)
// ============================================================================

function setTradeType(type) {
  state.tradeType = type;
  document.getElementById('btnTypeBuy').classList.toggle('active', type === 'BUY');
  document.getElementById('btnTypeSell').classList.toggle('active', type === 'SELL');

  document.getElementById('lblCurrencySelect').textContent = type === 'BUY' ? 'Target Currency to Buy:' : 'Source Currency to Sell:';
  document.getElementById('lblAmountInput').textContent = type === 'BUY' ? 'Amount to Buy:' : 'Amount to Sell:';
  document.getElementById('lblEstimateTotal').textContent = type === 'BUY' ? 'Total Cost (PLN):' : 'Estimated Return (PLN):';

  updateTradeEstimate();
}

function updateTradeEstimate() {
  const currency = document.getElementById('selectTradeCurrency').value;
  const amount = parseFloat(document.getElementById('inputTradeAmount').value) || 0;
  document.getElementById('addonCurrency').textContent = currency;

  const rateObj = state.rates.find(r => r.code === currency);
  if (rateObj) {
    const rate = state.tradeType === 'BUY' ? rateObj.sellRate : rateObj.buyRate;
    const totalPln = (amount * rate).toFixed(2);
    document.getElementById('estRate').textContent = `1 ${currency} = ${rate.toFixed(4)} PLN`;
    document.getElementById('estTotal').textContent = `${totalPln} PLN`;
  }

  const btnText = document.getElementById('btnSubmitText');
  if (state.networkState !== 'offline') {
    btnText.textContent = state.tradeType === 'BUY'
      ? `Confirm Buy ${amount > 0 ? amount : ''} ${currency}`
      : `Confirm Sell ${amount > 0 ? amount : ''} ${currency}`;
  }

  document.getElementById('tradeValidationError').classList.add('hidden');
}

async function submitTradeAction() {
  const errorBox = document.getElementById('tradeValidationError');
  const errorTitle = document.getElementById('tradeErrorTitle');
  const errorMsg = document.getElementById('tradeErrorMessage');
  const submitBtn = document.getElementById('btnSubmitTrade');
  const spinner = document.getElementById('submitSpinner');
  const btnText = document.getElementById('btnSubmitText');

  errorBox.classList.add('hidden');

  if (!state.token) {
    openAuthModal('login');
    return;
  }

  if (state.networkState === 'offline') {
    errorTitle.textContent = 'Offline — Action Blocked';
    errorMsg.textContent = 'Cannot execute trade without server confirmation. Balances were not modified.';
    errorBox.classList.remove('hidden');
    return;
  }

  const currency = document.getElementById('selectTradeCurrency').value;
  const amount = parseFloat(document.getElementById('inputTradeAmount').value);

  if (isNaN(amount) || amount <= 0) {
    errorTitle.textContent = 'Validation Error';
    errorMsg.textContent = 'Please enter a valid positive amount greater than zero.';
    errorBox.classList.remove('hidden');
    return;
  }

  submitBtn.disabled = true;
  spinner.classList.remove('hidden');
  btnText.textContent = 'Processing Transaction with Service...';

  const endpoint = state.tradeType === 'BUY' ? '/trade/buy' : '/trade/sell';
  const sourceCurr = state.tradeType === 'BUY' ? 'PLN' : currency;
  const cachedSourceWallet = (state.wallets || []).find(w => w.currency === sourceCurr);
  const body = state.tradeType === 'BUY'
    ? { targetCurrency: currency, targetAmount: amount, expectedVersion: cachedSourceWallet?.version }
    : { sourceCurrency: currency, sourceAmount: amount, expectedVersion: cachedSourceWallet?.version };

  try {
    const receipt = await apiRequest(endpoint, 'POST', body, true);
    showReceiptModal(receipt);

    document.getElementById('inputTradeAmount').value = '';
    updateTradeEstimate();

    await Promise.all([loadBalances(), loadHistory()]);
  } catch (err) {
    if (err.status === 409 && err.data?.code === 'STALE_WALLET_VERSION') {
      errorTitle.textContent = 'Stale Wallet Version — Operation Broken';
      errorMsg.textContent = err.message;
      errorBox.classList.remove('hidden');
      loadBalances(); // Refresh stale local snapshot
    } else if (err.isValidationError || err.isAuthError) {
      errorTitle.textContent = err.isAuthError ? 'Authorisation Rejected' : 'Validation Error';
      errorMsg.textContent = err.message;
      errorBox.classList.remove('hidden');
    } else if (err.isNetworkError) {
      errorTitle.textContent = 'Connection Interrupted — Outcome Unconfirmed';
      errorMsg.textContent = 'Could not reach server to confirm transaction. Refresh balances once back online before retrying.';
      errorBox.classList.remove('hidden');
    } else {
      errorTitle.textContent = `Server Error (HTTP ${err.status})`;
      errorMsg.textContent = err.message;
      errorBox.classList.remove('hidden');
    }
  } finally {
    submitBtn.disabled = state.networkState === 'offline';
    spinner.classList.add('hidden');
    updateTradeEstimate();
  }
}

// ============================================================================
// 5. WALLET BALANCES, SIMULATED FUNDING & TRANSACTION HISTORY
// ============================================================================

function renderCachedWalletView() {
  document.getElementById('portfolioTotal').textContent = `${Number(state.portfolioTotal || 0).toFixed(2)} PLN`;
  const syncLabel = state.balancesCachedAt ? new Date(state.balancesCachedAt).toLocaleTimeString() : 'Unknown';
  document.getElementById('portfolioLastSync').textContent = state.networkState === 'offline'
    ? `⚠️ Offline — Cached snapshot from ${syncLabel}`
    : `Last synced: ${syncLabel}`;

  const plnWallet = (state.wallets || []).find(w => w.currency === 'PLN');
  if (plnWallet) {
    document.getElementById('headerBalancePln').textContent = `${plnWallet.balance.toFixed(2)} zł`;
  }
  renderWallets(state.wallets || []);
}

async function loadBalances() {
  if (!state.token) return;
  try {
    const data = await apiRequest('/wallet/balances', 'GET');
    state.portfolioTotal = data.portfolioTotalPln;
    state.wallets = data.wallets || [];
    state.balancesCachedAt = data.lastSyncedAt || new Date().toISOString();
    saveLocalCache();

    renderCachedWalletView();
  } catch (err) {
    if (err.isNetworkError && state.wallets.length > 0) {
      renderCachedWalletView();
    }
  }
}

function renderWallets(wallets) {
  const list = document.getElementById('walletList');
  list.innerHTML = '';

  for (const w of wallets) {
    const row = document.createElement('div');
    row.className = 'wallet-row';
    row.innerHTML = `
      <div>
        <span class="wallet-currency">${w.currency} <small style="color:#64748b; font-weight:500;">v${w.version || 1}</small></span>
        <div style="font-size: 7.5pt; color: #64748b;">≈ ${w.valueInPln.toFixed(2)} PLN</div>
      </div>
      <span class="wallet-balance">${w.balance.toFixed(w.currency === 'PLN' ? 2 : 4)}</span>
    `;
    list.appendChild(row);
  }
}

async function loadHistory() {
  if (!state.token) return;
  const cue = document.getElementById('historyFreshnessCue');
  try {
    const data = await apiRequest('/transactions/history', 'GET');
    state.transactions = data.transactions || [];
    state.txCachedAt = new Date().toISOString();
    saveLocalCache();

    renderHistory(state.transactions, false);
    cue.textContent = `Authoritative ledger for ${state.user?.email} • Synced ${new Date(state.txCachedAt).toLocaleTimeString()}`;
  } catch (err) {
    if (err.isNetworkError) {
      renderHistory(state.transactions, true);
      const cachedTime = state.txCachedAt ? new Date(state.txCachedAt).toLocaleTimeString() : 'earlier';
      cue.textContent = `⚠️ Offline — Showing cached history from ${cachedTime}`;
    }
  }
}

function renderHistory(transactions, isOffline) {
  const list = document.getElementById('historyList');
  if (!list) return;
  list.innerHTML = '';

  if (!transactions || transactions.length === 0) {
    list.innerHTML = `<div class="wallet-row"><span style="color:#64748b; font-size:8.5pt;">${isOffline ? 'No cached transactions available offline.' : 'No transactions recorded yet for your account.'}</span></div>`;
    return;
  }

  for (const tx of transactions) {
    const card = document.createElement('div');
    card.className = 'history-card';
    const badgeClass = tx.type === 'FUND' ? 'type-fund' : tx.type === 'BUY' ? 'type-buy' : 'type-sell';
    const summary = tx.type === 'FUND'
      ? `+${tx.targetAmount.toFixed(2)} PLN (Simulated)`
      : `${tx.sourceAmount} ${tx.sourceCurrency} → ${tx.targetAmount} ${tx.targetCurrency}`;

    card.innerHTML = `
      <div class="history-top">
        <span class="history-type ${badgeClass}">${tx.type}</span>
        <span class="history-amount">${summary}</span>
      </div>
      <div class="history-meta">
        <span>Rate: ${tx.exchangeRate.toFixed(4)}</span>
        <span>${new Date(tx.executedAt).toLocaleString()}</span>
      </div>
    `;
    list.appendChild(card);
  }
}

function openFundModal() {
  if (!state.token) {
    openAuthModal('login');
    return;
  }
  if (state.networkState === 'offline') {
    showNetworkError('Offline: Simulated account funding requires server confirmation.');
    return;
  }
  document.getElementById('modalFund').classList.remove('hidden');
  document.getElementById('fundValidationError').classList.add('hidden');
}

function closeFundModal() {
  document.getElementById('modalFund').classList.add('hidden');
}

async function submitFundAction() {
  const amount = parseFloat(document.getElementById('inputFundAmount').value);
  const errorBox = document.getElementById('fundValidationError');
  const errorMsg = document.getElementById('fundErrorMessage');
  const submitBtn = document.getElementById('btnSubmitFund');
  const spinner = document.getElementById('fundSpinner');
  const btnText = document.getElementById('btnFundText');

  errorBox.classList.add('hidden');

  if (isNaN(amount) || amount <= 0) {
    errorBox.classList.remove('hidden');
    errorMsg.textContent = 'Please enter a valid funding amount.';
    return;
  }

  submitBtn.disabled = true;
  spinner.classList.remove('hidden');
  btnText.textContent = 'Authorizing Deposit...';

  try {
    const receipt = await apiRequest('/wallet/fund', 'POST', { amountPln: amount }, true);
    closeFundModal();
    showReceiptModal(receipt);
    await Promise.all([loadBalances(), loadHistory()]);
  } catch (err) {
    errorBox.classList.remove('hidden');
    errorMsg.textContent = err.isNetworkError
      ? 'Connection lost before confirmation. Balances were not invented locally.'
      : err.message;
  } finally {
    submitBtn.disabled = false;
    spinner.classList.add('hidden');
    btnText.textContent = 'Deposit Simulated PLN';
  }
}

// ============================================================================
// 6. RECEIPT & TAB NAVIGATION
// ============================================================================

function showReceiptModal(receipt) {
  const details = document.getElementById('receiptDetails');
  const modal = document.getElementById('modalReceipt');

  if (receipt.transactionType === 'FUND') {
    details.innerHTML = `
      <div><strong>Transaction ID:</strong> #${receipt.transactionId}</div>
      <div><strong>Type:</strong> Simulated Deposit (FUND)</div>
      <div><strong>Amount Credited:</strong> +${receipt.amountFunded.toFixed(2)} PLN</div>
      <div><strong>New Balance:</strong> ${receipt.newBalance.toFixed(2)} PLN</div>
      <div><strong>Idempotency Key:</strong> <span style="font-family: monospace; font-size: 7pt;">${receipt.idempotencyKey}</span></div>
      <div><strong>Committed At:</strong> ${new Date(receipt.executedAt).toLocaleTimeString()}</div>
    `;
  } else {
    details.innerHTML = `
      <div><strong>Transaction ID:</strong> #${receipt.transactionId}</div>
      <div><strong>Type:</strong> Currency ${receipt.transactionType}</div>
      <div><strong>Debited:</strong> ${receipt.sourceAmountDeducted} ${receipt.sourceCurrency}</div>
      <div><strong>Credited:</strong> +${receipt.targetAmountCredited} ${receipt.targetCurrency}</div>
      <div><strong>Authoritative Rate:</strong> 1 ${receipt.targetCurrency === 'PLN' ? receipt.sourceCurrency : receipt.targetCurrency} = ${receipt.appliedRate} PLN</div>
      <div><strong>Idempotency Key:</strong> <span style="font-family: monospace; font-size: 7pt;">${receipt.idempotencyKey}</span></div>
      <div><strong>Committed At:</strong> ${new Date(receipt.executedAt).toLocaleTimeString()}</div>
    `;
  }

  modal.classList.remove('hidden');
}

function closeReceiptModal() {
  document.getElementById('modalReceipt').classList.add('hidden');
}

function switchTab(tabId) {
  state.currentTab = tabId;
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));

  if (tabId === 'rates') {
    document.getElementById('tabRates').classList.add('active');
    document.getElementById('navRates').classList.add('active');
  } else if (tabId === 'trade') {
    document.getElementById('tabTrade').classList.add('active');
    document.getElementById('navTrade').classList.add('active');
    updateTradeEstimate();
  } else if (tabId === 'wallet') {
    document.getElementById('tabWallet').classList.add('active');
    document.getElementById('navWallet').classList.add('active');
    if (state.token && state.networkState !== 'offline') loadBalances();
  } else if (tabId === 'history') {
    document.getElementById('tabHistory').classList.add('active');
    document.getElementById('navHistory').classList.add('active');
    if (state.token && state.networkState !== 'offline') loadHistory();
  }
}

function startClock() {
  const update = () => {
    const d = new Date();
    document.getElementById('statusTime').textContent =
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  update();
  setInterval(update, 1000);
}

window.addEventListener('DOMContentLoaded', async () => {
  startClock();
  loadLocalCache();
  updateAuthUI();
  await verifySignedInSessionOnStartup();
  await Promise.all([loadRates(), loadRateHistory()]);
  if (state.token) {
    await Promise.all([loadBalances(), loadHistory()]);
  }
});
