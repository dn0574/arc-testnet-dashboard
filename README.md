# Arc Testnet Dashboard

A browser-side JSON-RPC client for inspecting Arc Testnet. No build step, no dependencies, no wallet connection, no keys. The page sends standard `eth_*` requests directly from the browser to the endpoint you enter and renders the answers.

Live: https://dn0574.github.io/arc-testnet-dashboard/

## Features

- **Network overview** — chain ID against the expected `5042002`, latest block, gas price, base fee, and the slowest RPC round trip of the check.
- **RPC health check** — one request per method with the round-trip time and the parsed result for `eth_chainId`, `eth_blockNumber`, `eth_gasPrice`, and the Arc-only `arc_getVersion`.
- **Recent blocks** — the latest block plus the five before it: age, local timestamp, transaction count, and gas used against the block limit.
- **Address inspector** — `eth_getBalance` (USDC at 18 decimals, shown with a 6-decimal view as well), `eth_getTransactionCount` and `eth_getCode` to tell an EOA from a contract.
- **Transaction inspector** — `eth_getTransactionByHash` and `eth_getTransactionReceipt`: status, block, from/to, value, nonce, input size, gas used, effective gas price, and the fee actually paid in USDC.
- **Gas and fee estimator** — a 21,000-gas transfer priced at the current gas price, and `eth_estimateGas` for an arbitrary call (from, to, USDC value, calldata) with the resulting cost in USDC.
- **Raw JSON-RPC** — every request is logged with its method, parameters, latency and raw result, and a manual method/params form sends ad-hoc requests.

Endpoint presets cover the primary endpoint and two third-party providers (dRPC, QuickNode). If the selected primary host does not answer at the network level, the page retries once against dRPC and says so in the status line.

## Arc Testnet parameters

| Parameter | Value |
| --- | --- |
| Chain ID | `5042002` (`0x4cef52`) |
| RPC (HTTP) | `https://rpc.testnet.arc.io` |
| RPC (HTTP, legacy hostname) | `https://rpc.testnet.arc.network` — no longer resolves (NXDOMAIN, checked 2026-12-06) |
| RPC (WebSocket) | `wss://rpc.testnet.arc.io` |
| Currency | USDC (native gas token) |
| Explorer | https://explorer.testnet.arc.io |
| Gas tracker | https://explorer.testnet.arc.io/gas-tracker |
| Faucet | https://faucet.circle.com |

## Values observed on 2026-12-06

Against `https://rpc.testnet.arc.io`:

| Call | Answer |
| --- | --- |
| `eth_chainId` | `0x4cef52` (5042002) |
| `eth_blockNumber` | `0x485889b` (75,860,123) |
| `eth_gasPrice` | `0x5d21dba00` (25 gwei) |
| latest block `baseFeePerGas` | `0x4a817c800` (20 gwei) |
| `web3_clientVersion` | `arc/v1` |
| `net_version` | `5042002` |
| `arc_getVersion` | `{"git_version":"v0.9.0-rc4","git_commit":"3d8481bb…","cargo_version":"v0.9.0-rc4 (3d8481bb)"}` |
| `eth_estimateGas` (plain transfer) | `0x5208` (21,000) |

The endpoint answers `POST` with `Access-Control-Allow-Origin` echoing the request origin, so the page can run straight from GitHub Pages.

A first cross-provider check on the same day found the same commit (`3d8481bb`) reported as `v0.9.0-rc4` by the primary and QuickNode endpoints and as `v0.9.0` by dRPC, which is the kind of difference this dashboard exists to surface.

## Notes on the numbers

Arc differs from an Ethereum testnet in a few ways that this dashboard accounts for:

- **USDC is the gas token.** The native balance and `msg.value` use 18 decimals, while the USDC ERC-20 interface uses 6. The address inspector shows both views of a balance, and fees are computed from 18-decimal wei.
- **Fees are EIP-1559 based, with a documented 20 gwei `maxFeePerGas` floor.** The fee summary flags a gas price below that floor.
- **Blocks are sub-second.** Timestamps have one-second resolution, so several consecutive blocks can share a timestamp and the “age” column is coarse by nature.
- **The primary endpoint is load balanced.** A request can land on a backend that has not imported the newest block yet and return `-32014`; retrying after a moment is the documented workaround.
- **`arc_getVersion` is Arc-specific.** It returns the node build (git version, short hash, cargo version) on the primary endpoint. It is treated as optional, because third-party endpoints may not expose the `arc` namespace.

## Run

No build step. Open `index.html` in a browser, or serve the directory:

```bash
python -m http.server 8080
```

Then open http://localhost:8080/.

`index.html` holds the markup and styles; `app.js` holds the JSON-RPC client and rendering.

## Files

```text
index.html   page markup and styles
app.js       JSON-RPC client, inspectors, fee estimator
TESTING.md   manual test checklist
LICENSE      MIT
```

## Limitations

- Browser CORS policy can block a public endpoint; the page then reports the failure per method instead of failing silently.
- Public endpoints may rate limit. There is no caching: every number on the page comes from a live request.
- The dashboard is read-only. It does not sign, send, or simulate transactions, and it asks for no keys or wallet connection.
- Values depend entirely on the endpoint that answered. Providers can run different backend versions, so compare results across providers before reporting a discrepancy.

## References

- Arc RPC endpoints and supported methods: https://docs.arc.io/arc/references/rpc-endpoints
- Arc EVM differences: https://docs.arc.io/arc/references/evm-differences
- Gas and fees: https://docs.arc.io/arc/references/gas-and-fees
- Ethereum JSON-RPC reference: https://ethereum.org/developers/docs/apis/json-rpc/

## Disclaimer

Independent community research and QA tool. Not an official Circle or Arc product.
