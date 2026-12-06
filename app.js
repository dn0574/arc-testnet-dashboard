'use strict';

/*
  Arc Testnet Dashboard

  A read-only JSON-RPC client for Arc Testnet. Every value on the page is fetched
  from the endpoint the user selects. Nothing is signed, sent, or stored.

  Arc specifics reflected here:
  - USDC is the native gas token and the native balance uses 18 decimals
    (the ERC-20 interface uses 6). Balance and fee views show both.
  - gas pricing is EIP-1559 based; the documented mempool floor for maxFeePerGas
    is 20 gwei, which the fee summary checks against.
  - arc_getVersion is an Arc-only method; it is treated as optional, since
    third-party endpoints may not expose the arc namespace.
*/

const EXPECTED_CHAIN_ID = 5042002;
const TRANSFER_GAS = 21000n;
const GWEI = 1000000000n;
const FEE_FLOOR_WEI = 20n * GWEI;
const EXPLORER = 'https://explorer.testnet.arc.io';
const KNOWN_ENDPOINTS = ['https://rpc.testnet.arc.io', 'https://rpc.drpc.testnet.arc.io'];
const HEALTH_METHODS = ['eth_chainId', 'eth_blockNumber', 'eth_gasPrice', 'arc_getVersion'];
const BLOCK_COUNT = 6;
const LOG_LIMIT = 30;
const TX_TYPES = { '0x0': 'legacy', '0x1': 'EIP-2930', '0x2': 'EIP-1559', '0x3': 'EIP-4844 blob', '0x4': 'EIP-7702' };

const $ = (id) => document.getElementById(id);
const make = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
};

const logEntries = [];
let lastGasPrice = null;
let fallbackNote = null;

/* ---------- formatting ---------- */

function isAddress(value) {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

function isHash(value) {
  return /^0x[0-9a-fA-F]{64}$/.test(value);
}

function toBigInt(hex) {
  if (typeof hex !== 'string') throw new Error('Expected a hex quantity, received ' + JSON.stringify(hex));
  if (hex === '0x') return 0n;
  if (!/^0x[0-9a-fA-F]+$/.test(hex)) throw new Error('Unexpected hex quantity: ' + hex);
  return BigInt(hex);
}

function formatUnits(value, decimals, maxFractionDigits) {
  const negative = value < 0n;
  let rest = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = rest / base;
  let fraction = (rest % base).toString().padStart(decimals, '0');
  if (maxFractionDigits !== undefined && maxFractionDigits !== null) {
    fraction = fraction.slice(0, maxFractionDigits);
  }
  fraction = fraction.replace(/0+$/, '');
  return (negative ? '-' : '') + whole.toString() + (fraction ? '.' + fraction : '');
}

const gweiText = (wei) => formatUnits(wei, 9, 3) + ' gwei';
const usdcText = (wei) => formatUnits(wei, 18, 12) + ' USDC';

function group(value) {
  const text = typeof value === 'bigint' ? value.toString() : String(Math.trunc(Number(value)));
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function parseUnits(text, decimals) {
  const clean = String(text).trim();
  if (!/^\d*\.?\d*$/.test(clean) || clean === '' || clean === '.') {
    throw new Error('Enter a decimal amount such as 0.25');
  }
  const parts = clean.split('.');
  const whole = parts[0] === '' ? '0' : parts[0];
  const fraction = parts[1] || '';
  if (fraction.length > decimals) throw new Error('Too many decimal places for ' + decimals + ' decimals');
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0');
}

function timeText(seconds) {
  const date = new Date(seconds * 1000);
  const pad = (value) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' +
    pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
}

function ageText(seconds) {
  const diff = Math.round(Date.now() / 1000) - seconds;
  if (diff < 1) return 'now';
  if (diff < 60) return diff + ' s';
  if (diff < 3600) return Math.round(diff / 60) + ' min';
  if (diff < 86400) return (diff / 3600).toFixed(1) + ' h';
  return Math.floor(diff / 86400) + ' d';
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch (error) {
    return url;
  }
}

function link(href, text) {
  const anchor = make('a', 'mono', text);
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}

/* ---------- endpoint and requests ---------- */

function endpoint() {
  return ($('rpc').value || '').trim().replace(/\/+$/, '');
}

async function postRpc(url, method, params) {
  const started = performance.now();
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    });
  } catch (error) {
    const failure = new Error('no response');
    failure.network = true;
    failure.ms = Math.round(performance.now() - started);
    throw failure;
  }
  const ms = Math.round(performance.now() - started);
  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new Error('HTTP ' + response.status + ' with a body that is not JSON');
  }
  return { body, ms, url };
}

function record(method, params, ms, url, result, error) {
  logEntries.unshift({ method, params, ms, url, result, error });
  if (logEntries.length > LOG_LIMIT) logEntries.length = LOG_LIMIT;
  renderLog();
}

function renderLog() {
  const pre = $('raw');
  if (!pre) return;
  if (!logEntries.length) {
    pre.textContent = 'No requests yet.';
    return;
  }
  pre.textContent = logEntries
    .map((entry) => {
      const params = entry.params && entry.params.length ? ' ' + JSON.stringify(entry.params) : '';
      const head = entry.method + params + '  →  ' + entry.ms + ' ms · ' + hostOf(entry.url);
      const body = entry.error ? 'error: ' + entry.error : JSON.stringify(entry.result, null, 2);
      return head + '\n' + body;
    })
    .join('\n\n');
}

/*
  A single JSON-RPC round trip. If the selected host does not answer at the
  network level (offline, CORS, DNS) the other known Arc Testnet host is tried
  once, and the selection follows the host that answered.
*/
async function request(method, params = []) {
  const selected = endpoint();
  if (!/^https?:\/\//i.test(selected)) throw new Error('Set an http(s) RPC endpoint first.');

  let attempt;
  try {
    attempt = await postRpc(selected, method, params);
  } catch (error) {
    if (!error.network) {
      record(method, params, error.ms || 0, selected, null, error.message);
      throw error;
    }
    const alternative = KNOWN_ENDPOINTS.includes(selected) ? KNOWN_ENDPOINTS.find((url) => url !== selected) : null;
    if (alternative) {
      try {
        const retry = await postRpc(alternative, method, params);
        $('rpc').value = alternative;
        const preset = $('rpcPreset');
        if (preset) preset.value = alternative;
        fallbackNote = hostOf(selected) + ' did not answer; switched to ' + hostOf(alternative) + '.';
        attempt = retry;
      } catch (retryError) {
        const message = 'No response from ' + hostOf(selected) + ' or ' + hostOf(alternative) + '. The host may block requests from this browser (CORS) or be offline.';
        record(method, params, error.ms || 0, selected, null, message);
        throw new Error(message);
      }
    } else {
      const message = 'No response from ' + hostOf(selected) + '. The host may block requests from this browser (CORS) or be offline.';
      record(method, params, error.ms || 0, selected, null, message);
      throw new Error(message);
    }
  }

  if (attempt.body && attempt.body.error) {
    const rpcError = attempt.body.error;
    const message = 'RPC error ' + (rpcError.code === undefined ? '' : rpcError.code) + ': ' + (rpcError.message || JSON.stringify(rpcError));
    record(method, params, attempt.ms, attempt.url || selected, null, message);
    throw new Error(message);
  }

  const result = attempt.body ? attempt.body.result : null;
  record(method, params, attempt.ms, attempt.url || selected, result, null);
  return { result, ms: attempt.ms, url: attempt.url || selected };
}

/* ---------- rendering helpers ---------- */

function setStatus(text, tone) {
  const status = $('status');
  status.textContent = text;
  status.className = 'small ' + (tone || 'muted');
}

function setCard(id, text, tone) {
  const card = $(id);
  if (!card) return;
  card.textContent = text;
  card.className = 'value' + (tone ? ' ' + tone : '');
}

function renderKv(target, rows) {
  target.textContent = '';
  const list = make('dl', 'kv');
  for (const [key, value] of rows) {
    list.append(make('dt', null, key));
    const cell = make('dd');
    if (value instanceof Node) cell.append(value);
    else cell.textContent = value === undefined || value === null ? '—' : String(value);
    list.append(cell);
  }
  target.append(list);
}

function showError(target, message) {
  target.textContent = '';
  target.append(make('p', 'err', message));
}

function describe(method, result) {
  try {
    if (method === 'eth_chainId') {
      const chainId = toBigInt(result);
      return String(chainId) + '  (' + result + ')';
    }
    if (method === 'eth_blockNumber') return group(toBigInt(result));
    if (method === 'eth_gasPrice') return gweiText(toBigInt(result));
    if (method === 'arc_getVersion') {
      if (result === null || result === undefined) return 'exposed (empty result)';
      if (typeof result === 'string') return result === '' ? 'exposed (empty string)' : result;
      const version = result.git_version || result.cargo_version;
      if (typeof version === 'string') {
        return result.git_short_hash ? version + ' (' + result.git_short_hash + ')' : version;
      }
      return JSON.stringify(result);
    }
    return JSON.stringify(result);
  } catch (error) {
    return JSON.stringify(result);
  }
}

/* ---------- network overview ---------- */

function resetResults() {
  ['chain', 'block', 'gas', 'base', 'latency', 'arc'].forEach((id) => setCard(id, '—'));
  $('healthBody').innerHTML = '';
  $('blocksBody').innerHTML = '';
  lastGasPrice = null;
  renderFeeSummary();
}

function renderHealth(rows) {
  const body = $('healthBody');
  body.textContent = '';
  for (const row of rows) {
    const tr = make('tr');
    const method = make('td');
    method.append(make('span', 'mono', row.method));
    const status = make('td');
    status.append(make('span', 'pill ' + (row.ok ? 'ok' : 'bad'), row.ok ? 'ok' : 'failed'));
    const result = make('td');
    if (row.ok) result.textContent = row.display;
    else result.append(make('span', 'err', row.display));
    const latency = make('td', 'muted', row.ms + ' ms');
    tr.append(method, status, result, latency);
    body.append(tr);
  }
}

function applyOverview(rows) {
  const found = (method) => rows.find((row) => row.method === method);

  const chainRow = found('eth_chainId');
  if (chainRow && chainRow.ok) {
    const chainId = Number(toBigInt(chainRow.result));
    if (chainId === EXPECTED_CHAIN_ID) setCard('chain', String(chainId) + ' ✓', 'ok');
    else setCard('chain', String(chainId) + ' (expected ' + EXPECTED_CHAIN_ID + ')', 'bad');
  }

  const blockRow = found('eth_blockNumber');
  if (blockRow && blockRow.ok) setCard('block', group(toBigInt(blockRow.result)));

  const gasRow = found('eth_gasPrice');
  if (gasRow && gasRow.ok) {
    lastGasPrice = toBigInt(gasRow.result);
    setCard('gas', gweiText(lastGasPrice));
    renderFeeSummary();
  }

  const arcRow = found('arc_getVersion');
  if (arcRow && arcRow.ok) {
    const shown = arcRow.display.length > 22 ? 'exposed' : arcRow.display;
    setCard('arc', shown);
  } else {
    setCard('arc', 'not exposed', 'muted');
  }

  const latencies = rows.filter((row) => row.ok).map((row) => row.ms);
  if (latencies.length) setCard('latency', Math.max.apply(null, latencies) + ' ms');
  else setCard('latency', 'no reply', 'bad');
}

async function loadBlocks(latestNumber) {
  const numbers = [];
  for (let index = 0n; index < BigInt(BLOCK_COUNT); index += 1n) {
    const number = latestNumber - index;
    if (number < 0n) break;
    numbers.push(number);
  }

  const fetched = await Promise.all(
    numbers.map(async (number) => {
      try {
        const response = await request('eth_getBlockByNumber', ['0x' + number.toString(16), false]);
        return { number, block: response.result };
      } catch (error) {
        return { number, error: error.message };
      }
    })
  );

  const body = $('blocksBody');
  body.textContent = '';

  for (const item of fetched) {
    const tr = make('tr');
    tr.append(make('td', 'mono', group(item.number)));

    if (item.error || !item.block) {
      const cell = make('td', 'err', item.error || 'empty response');
      cell.colSpan = 4;
      tr.append(cell);
      body.append(tr);
      continue;
    }

    const block = item.block;
    const timestamp = Number(toBigInt(block.timestamp));
    const txCount = Array.isArray(block.transactions) ? block.transactions.length : 0;
    const gasUsed = toBigInt(block.gasUsed);
    const gasLimit = toBigInt(block.gasLimit);
    const usedPct = gasLimit > 0n ? Number((gasUsed * 1000n) / gasLimit) / 10 : 0;

    tr.append(
      make('td', 'muted', timestamp ? ageText(timestamp) : '—'),
      make('td', 'muted', timestamp ? timeText(timestamp) : '—'),
      make('td', null, group(txCount)),
      make('td', null, group(gasUsed) + ' / ' + group(gasLimit) + ' (' + usedPct + '%)')
    );
    body.append(tr);
  }

  const newest = fetched.find((item) => item.block);
  if (newest && newest.block && newest.block.baseFeePerGas) {
    setCard('base', gweiText(toBigInt(newest.block.baseFeePerGas)));
  }
}

async function check() {
  const url = endpoint();
  if (!/^https?:\/\//i.test(url)) {
    setStatus('Enter an http(s) RPC endpoint first.', 'err');
    return;
  }

  const button = $('check');
  button.disabled = true;
  fallbackNote = null;
  resetResults();
  setStatus('Querying ' + hostOf(url) + ' …');

  const rows = [];
  for (const method of HEALTH_METHODS) {
    const started = performance.now();
    try {
      const response = await request(method);
      rows.push({ method, ok: true, ms: response.ms, result: response.result, display: describe(method, response.result) });
    } catch (error) {
      rows.push({ method, ok: false, ms: Math.round(performance.now() - started), display: error.message });
    }
  }

  renderHealth(rows);
  applyOverview(rows);

  const blockRow = rows.find((row) => row.method === 'eth_blockNumber');
  if (blockRow && blockRow.ok) {
    try {
      await loadBlocks(toBigInt(blockRow.result));
    } catch (error) {
      $('blocksBody').textContent = 'Block list failed: ' + error.message;
    }
  }

  const failed = rows.filter((row) => !row.ok).length;
  const where = hostOf(endpoint());
  const suffix = fallbackNote ? ' ' + fallbackNote : '';
  if (failed === 0) setStatus('All ' + rows.length + ' checks passed on ' + where + '.' + suffix);
  else setStatus(failed + ' of ' + rows.length + ' checks failed on ' + where + '.' + suffix, 'err');

  button.disabled = false;
}

/* ---------- fee summary ---------- */

function renderFeeSummary() {
  const target = $('feeSummary');
  if (!target) return;

  if (lastGasPrice === null) {
    target.textContent = '';
    target.append(make('p', 'muted small', 'Gas price not loaded yet. Press “Check network”.'));
    return;
  }

  const transferFee = TRANSFER_GAS * lastGasPrice;
  const rows = [
    ['Gas price', gweiText(lastGasPrice) + '  (' + group(lastGasPrice) + ' wei)'],
    ['Simple transfer', usdcText(transferFee) + '  at ' + group(TRANSFER_GAS) + ' gas'],
    ['Simple transfer in wei', group(transferFee) + ' wei'],
    [
      'maxFeePerGas floor',
      lastGasPrice < FEE_FLOOR_WEI
        ? 'Below the documented 20 gwei floor. The mempool may reject a transaction priced this low.'
        : 'At or above the documented 20 gwei floor.'
    ]
  ];
  renderKv(target, rows);
}

/* ---------- address inspector ---------- */

async function inspectAddress() {
  const address = $('addr').value.trim();
  const target = $('addrResult');
  target.textContent = '';

  if (!isAddress(address)) {
    showError(target, 'Enter a 20-byte address: 0x followed by 40 hex characters.');
    return;
  }

  const button = $('addrBtn');
  button.disabled = true;
  target.append(make('p', 'muted small', 'Reading ' + address + ' …'));

  try {
    const results = await Promise.all([
      request('eth_getBalance', [address, 'latest']),
      request('eth_getTransactionCount', [address, 'latest']),
      request('eth_getCode', [address, 'latest'])
    ]);

    const balanceWei = toBigInt(results[0].result);
    const nonce = Number(toBigInt(results[1].result));
    const code = typeof results[2].result === 'string' ? results[2].result : '';
    const codeBytes = code.length > 2 ? (code.length - 2) / 2 : 0;

    renderKv(target, [
      ['Address', make('span', 'mono', address)],
      ['Balance', formatUnits(balanceWei / 1000000000000n, 6, 6) + ' USDC  (6-decimal view, truncated)'],
      ['Native balance', group(balanceWei) + ' wei  (18 decimals)'],
      ['Nonce (tx count)', group(nonce)],
      ['Account type', codeBytes === 0 ? 'No code: EOA or unused address' : 'Contract, ' + group(codeBytes) + ' bytes of code'],
      ['Explorer', link(EXPLORER + '/address/' + address, 'explorer.testnet.arc.io/address/' + address.slice(0, 10) + '…')]
    ]);
  } catch (error) {
    showError(target, 'Request failed: ' + error.message);
  } finally {
    button.disabled = false;
  }
}

/* ---------- transaction inspector ---------- */

async function inspectTransaction() {
  const hash = $('tx').value.trim();
  const target = $('txResult');
  target.textContent = '';

  if (!isHash(hash)) {
    showError(target, 'Enter a 32-byte transaction hash: 0x followed by 64 hex characters.');
    return;
  }

  const button = $('txBtn');
  button.disabled = true;
  target.append(make('p', 'muted small', 'Reading ' + hash + ' …'));

  try {
    const both = await Promise.all([
      request('eth_getTransactionByHash', [hash]),
      request('eth_getTransactionReceipt', [hash])
    ]);
    const tx = both[0].result;
    const receipt = both[1].result;

    if (!tx && !receipt) {
      showError(target, 'No transaction or receipt returned for this hash on this endpoint.');
      return;
    }

    const statusCell = make('span', 'pill ' + (receipt ? (receipt.status === '0x1' ? 'ok' : 'bad') : 'bad'),
      receipt ? (receipt.status === '0x1' ? 'success' : 'reverted') : 'no receipt');

    const blockHex = receipt && receipt.blockNumber ? receipt.blockNumber : tx && tx.blockNumber;
    const rows = [
      ['Status', statusCell],
      ['Block', blockHex ? group(toBigInt(blockHex)) : 'pending'],
      ['Hash', make('span', 'mono', hash)],
      ['From', make('span', 'mono', (tx && tx.from) || (receipt && receipt.from) || '—')],
      ['To', tx && tx.to ? make('span', 'mono', tx.to) : 'Contract creation' + (receipt && receipt.contractAddress ? ' (' + receipt.contractAddress + ')' : '')]
    ];

    if (tx && tx.value) {
      const value = toBigInt(tx.value);
      rows.push(['Value', usdcText(value) + '  (' + group(value) + ' wei)']);
    }
    if (tx && tx.nonce) rows.push(['Nonce', group(toBigInt(tx.nonce))]);
    if (tx && tx.type) rows.push(['Type', TX_TYPES[tx.type] ? tx.type + ' (' + TX_TYPES[tx.type] + ')' : tx.type]);
    if (tx && typeof tx.input === 'string') {
      rows.push(['Input data', tx.input.length > 2 ? group((tx.input.length - 2) / 2) + ' bytes' : 'none']);
    }

    if (receipt) {
      const gasUsed = toBigInt(receipt.gasUsed);
      const gasLimit = tx && tx.gas ? toBigInt(tx.gas) : null;
      rows.push(['Gas used', group(gasUsed) + (gasLimit === null ? '' : ' / ' + group(gasLimit))]);

      const effectivePrice = receipt.effectiveGasPrice
        ? toBigInt(receipt.effectiveGasPrice)
        : tx && tx.gasPrice
          ? toBigInt(tx.gasPrice)
          : null;
      if (effectivePrice !== null) {
        const fee = gasUsed * effectivePrice;
        rows.push(['Effective gas price', gweiText(effectivePrice)]);
        rows.push(['Fee paid', usdcText(fee) + '  (' + group(fee) + ' wei)']);
      }
      if (receipt.blockNumber) {
        const blockNumber = toBigInt(receipt.blockNumber);
        rows.push(['Explorer', link(EXPLORER + '/tx/' + hash, 'explorer.testnet.arc.io/tx/' + hash.slice(0, 10) + '…')]);
        rows.push(['Block explorer', link(EXPLORER + '/block/' + blockNumber.toString(), 'block ' + group(blockNumber))]);
      }
    } else {
      rows.push(['Note', 'No receipt yet. Arc may consume gas on some reverted transactions without producing a receipt, so a missing receipt is not proof of success.']);
    }

    renderKv(target, rows);
  } catch (error) {
    showError(target, 'Request failed: ' + error.message);
  } finally {
    button.disabled = false;
  }
}

/* ---------- gas estimate ---------- */

async function estimateGas() {
  const target = $('estResult');
  target.textContent = '';

  const call = {};
  const from = $('estFrom').value.trim();
  const to = $('estTo').value.trim();
  const valueText = $('estValue').value.trim();
  const data = $('estData').value.trim();

  if (from) {
    if (!isAddress(from)) return showError(target, 'From must be 0x followed by 40 hex characters.');
    call.from = from;
  }
  if (to) {
    if (!isAddress(to)) return showError(target, 'To must be 0x followed by 40 hex characters.');
    call.to = to;
  }
  if (!to && !data) {
    return showError(target, 'Enter a destination address, or leave it empty and provide deployment bytecode in data.');
  }
  if (data) {
    if (!/^0x([0-9a-fA-F]{2})*$/.test(data)) return showError(target, 'Data must be hex bytes starting with 0x.');
    call.data = data;
  }
  if (valueText) {
    try {
      call.value = '0x' + parseUnits(valueText, 18).toString(16);
    } catch (error) {
      return showError(target, error.message);
    }
  }

  const button = $('estBtn');
  button.disabled = true;
  target.append(make('p', 'muted small', 'Calling eth_estimateGas …'));

  try {
    if (lastGasPrice === null) {
      try {
        lastGasPrice = toBigInt((await request('eth_gasPrice')).result);
        setCard('gas', gweiText(lastGasPrice));
        renderFeeSummary();
      } catch (error) {
        lastGasPrice = null;
      }
    }

    const response = await request('eth_estimateGas', [call]);
    const gas = toBigInt(response.result);

    const rows = [
      ['Gas estimate', group(gas)],
      ['Gas price', lastGasPrice === null ? 'unavailable' : gweiText(lastGasPrice)],
      ['Estimated fee', lastGasPrice === null ? 'unavailable' : usdcText(gas * lastGasPrice)],
      ['Fee in wei', lastGasPrice === null ? '—' : group(gas * lastGasPrice) + ' wei']
    ];
    if (valueText) rows.push(['Value attached', valueText + ' USDC']);
    if (call.data) rows.push(['Calldata', group((call.data.length - 2) / 2) + ' bytes']);
    renderKv(target, rows);
  } catch (error) {
    showError(target, 'eth_estimateGas failed: ' + error.message);
  } finally {
    button.disabled = false;
  }
}

/* ---------- manual request ---------- */

async function sendManual() {
  const method = $('manMethod').value.trim();
  const rawParams = $('manParams').value.trim() || '[]';
  const errorBox = $('manError');
  errorBox.textContent = '';

  if (!method) {
    errorBox.textContent = 'Enter a method name.';
    return;
  }

  let params;
  try {
    params = JSON.parse(rawParams);
  } catch (error) {
    errorBox.textContent = 'Params must be valid JSON. ' + error.message;
    return;
  }
  if (!Array.isArray(params)) {
    errorBox.textContent = 'Params must be a JSON array.';
    return;
  }

  const button = $('manSend');
  button.disabled = true;
  try {
    await request(method, params);
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

/* ---------- wiring ---------- */

$('rpcPreset').addEventListener('change', (event) => {
  $('rpc').value = event.target.value;
});

$('check').addEventListener('click', check);
$('addrBtn').addEventListener('click', inspectAddress);
$('txBtn').addEventListener('click', inspectTransaction);
$('estBtn').addEventListener('click', estimateGas);
$('manSend').addEventListener('click', sendManual);

$('addr').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') inspectAddress();
});
$('tx').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') inspectTransaction();
});

renderLog();
setStatus('Press “Check network” to query ' + hostOf(endpoint()) + '.');
