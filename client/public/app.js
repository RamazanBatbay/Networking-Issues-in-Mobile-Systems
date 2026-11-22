/**
 * Mobile Currency Exchange Client Application
 * Connects to the authoritative web service backend over HTTP/HTTPS.
 * Implements representative read and write paths, idempotency keys, and explicit error states.
 */

const API_BASE = window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1')
  ? `${window.location.origin}/api`
  : 'http://127.0.0.1:3000/api';

// Application State
const state = {
  token: null,
  user: { email: 'student@vizja.pl', id: 1 },
  networkState: 'online', // 'online' | 'slow' | 'offline'
  currentTab: 'rates',
  rates: [],
  ratesPublishedAt: null,
  tradeType: 'BUY', // 'BUY' | 'SELL'
  balances: { PLN: 1000.0, EUR: 0.0, USD: 0.0, GBP: 0.0, CHF: 0.0 },
  portfolioTotal: 1000.0,
  lastAction: null // For banner retry
};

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
    showNetworkError('Network Connection Severed: Device is in offline mode.');
  }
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
 * - Checks offline state before transmitting
 * - Simulates 3.0s cellular latency under 'slow'
 * - Injects X-Idempotency-Key and Bearer JWT
 * - Distinguishes Network Failure (TypeError / Unreachable) from Validation Failure (HTTP 400)
 */
async function apiRequest(endpoint, method = 'GET', body = null, requireIdempotency = false) {
  state.lastAction = { endpoint, method, body, requireIdempotency };

  // 1. Immediate offline check
  if (state.networkState === 'offline') {
    showNetworkError('Network Unavailable: Cannot connect to exchange service while offline.');
    const err = new Error('NETWORK_UNAVAILABLE');
    err.isNetworkError = true;
    throw err;
  }

  // 2. Simulate wireless latency under Slow 3G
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

    // Service boundary error (Validation, Auth, or Business Logic error)
    if (!res.ok) {
      const err = new Error(data.error || `HTTP Error ${res.status}`);
      err.status = res.status;
      err.isValidationError = res.status === 400 || res.status === 409 || res.status === 422;
      err.data = data;
      throw err;
    }

    return data;
  } catch (err) {
    // Distinguish Network Error (DNS/TCP failed or server stopped) from Validation Error
    if (!err.isValidationError) {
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
    } else if (state.lastAction.endpoint.includes('/wallet')) {
      loadBalances();
    } else if (state.lastAction.endpoint.includes('/trade')) {
      submitTradeAction();
    }
  }
}

// ============================================================================
// 2. AUTHENTICATION SETUP
// ============================================================================

async function ensureAuthenticated() {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@vizja.pl',
        password: 'Password123!'
      })
    });
    const data = await res.json();
    if (res.ok && data.token) {
      state.token = data.token;
      state.user = data.user;
      document.getElementById('headerUserEmail').textContent = data.user.email;
    }
  } catch (e) {
    console.warn('Initial auth connection warning:', e.message);
  }
}

// ============================================================================
// 3. REPRESENTATIVE READ PATH: LOAD EXCHANGE RATES
// ============================================================================

async function loadRates() {
  const spinner = document.getElementById('ratesSpinner');
  const ratesList = document.getElementById('ratesList');
  const cue = document.getElementById('ratesFreshnessCue');

  spinner.classList.remove('hidden');
  cue.textContent = 'Updating rates from service...';

  try {
    const data = await apiRequest('/rates/latest', 'GET');
    state.rates = data.rates || [];
    state.ratesPublishedAt = data.ratesPublishedAt;

    renderRates();
    cue.textContent = `Live NBP Rates • Updated ${new Date().toLocaleTimeString()} (TTL: 15m)`;
  } catch (err) {
    if (err.isNetworkError) {
      cue.textContent = '⚠️ Using cached rates (Network unreachable)';
    } else {
      cue.textContent = `Error: ${err.message}`;
    }
  } finally {
    spinner.classList.add('hidden');
  }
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
  if (!rateObj) return;

  const rate = state.tradeType === 'BUY' ? rateObj.sellRate : rateObj.buyRate;
  const totalPln = (amount * rate).toFixed(2);

  document.getElementById('estRate').textContent = `1 ${currency} = ${rate.toFixed(4)} PLN`;
  document.getElementById('estTotal').textContent = `${totalPln} PLN`;

  const btnText = document.getElementById('btnSubmitText');
  btnText.textContent = state.tradeType === 'BUY'
    ? `Confirm Buy ${amount > 0 ? amount : ''} ${currency}`
    : `Confirm Sell ${amount > 0 ? amount : ''} ${currency}`;

  // Hide previous validation errors on input change
  document.getElementById('tradeValidationError').classList.add('hidden');
}

async function submitTradeAction() {
  const errorBox = document.getElementById('tradeValidationError');
  const errorMsg = document.getElementById('tradeErrorMessage');
  const submitBtn = document.getElementById('btnSubmitTrade');
  const spinner = document.getElementById('submitSpinner');
  const btnText = document.getElementById('btnSubmitText');

  errorBox.classList.add('hidden');

  const currency = document.getElementById('selectTradeCurrency').value;
  const amount = parseFloat(document.getElementById('inputTradeAmount').value);

  // Client pre-validation
  if (isNaN(amount) || amount <= 0) {
    errorBox.classList.remove('hidden');
    errorMsg.textContent = 'Please enter a valid positive amount greater than zero.';
    return;
  }

  // 1. Show Loading State (Tap initiates action)
  submitBtn.disabled = true;
  spinner.classList.remove('hidden');
  btnText.textContent = 'Processing Transaction with Service...';

  const endpoint = state.tradeType === 'BUY' ? '/trade/buy' : '/trade/sell';
  const body = state.tradeType === 'BUY'
    ? { targetCurrency: currency, targetAmount: amount }
    : { sourceCurrency: currency, sourceAmount: amount };

  try {
    // 2. Dispatch data-changing action with X-Idempotency-Key
    const receipt = await apiRequest(endpoint, 'POST', body, true);

    // 3. Show Confirmed Success State
    showReceiptModal(receipt);

    // Reset input
    document.getElementById('inputTradeAmount').value = '';
    updateTradeEstimate();

    // Refresh balances
    loadBalances();
  } catch (err) {
    // 4. Distinguish Validation Failure from Network Access Failure
    if (err.isValidationError) {
      errorBox.classList.remove('hidden');
      errorMsg.textContent = err.message;
    }
    // Network errors are automatically presented on the top network banner
  } finally {
    submitBtn.disabled = false;
    spinner.classList.add('hidden');
    updateTradeEstimate();
  }
}

// ============================================================================
// 5. WALLET BALANCES & SIMULATED FUNDING WRITE PATH
// ============================================================================

async function loadBalances() {
  try {
    const data = await apiRequest('/wallet/balances', 'GET');
    state.portfolioTotal = data.portfolioTotalPln;

    document.getElementById('portfolioTotal').textContent = `${data.portfolioTotalPln.toFixed(2)} PLN`;
    document.getElementById('portfolioLastSync').textContent = `Last synced: ${new Date(data.lastSyncedAt).toLocaleTimeString()}`;

    const plnWallet = (data.wallets || []).find(w => w.currency === 'PLN');
    if (plnWallet) {
      document.getElementById('headerBalancePln').textContent = `${plnWallet.balance.toFixed(2)} zł`;
    }

    renderWallets(data.wallets || []);
  } catch (err) {
    console.warn('Balance load warning:', err.message);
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
        <span class="wallet-currency">${w.currency}</span>
        <div style="font-size: 7.5pt; color: #64748b;">≈ ${w.valueInPln.toFixed(2)} PLN</div>
      </div>
      <span class="wallet-balance">${w.balance.toFixed(w.currency === 'PLN' ? 2 : 4)}</span>
    `;
    list.appendChild(row);
  }
}

function openFundModal() {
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
    loadBalances();
  } catch (err) {
    if (err.isValidationError) {
      errorBox.classList.remove('hidden');
      errorMsg.textContent = err.message;
    }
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
    loadBalances();
  }
}

// Clock updater
function startClock() {
  const update = () => {
    const d = new Date();
    document.getElementById('statusTime').textContent =
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  update();
  setInterval(update, 1000);
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', async () => {
  startClock();
  await ensureAuthenticated();
  await loadRates();
  await loadBalances();
});
