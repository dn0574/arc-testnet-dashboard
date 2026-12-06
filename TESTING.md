# Testing

Manual checks for the dashboard. Run them against the endpoint you intend to report on, and record the endpoint, date, and result of each run. A failed check should name the endpoint that was used, since providers run different backends.

## Load

- Page renders with no console errors.
- The six overview cards show `—` before the first check.
- The preset selector replaces the endpoint field.

## Network check

- Chain ID reads `5042002` with a check mark.
- Latest block is a number, and it increases between two checks a minute apart.
- Gas price is shown in gwei; compare with the explorer gas tracker for the same minute.
- Base fee is filled from the newest block.
- Health table: four rows, status `ok`, latency in milliseconds.
- The raw log lists `eth_chainId`, `eth_blockNumber`, `eth_gasPrice`, `arc_getVersion` and the six `eth_getBlockByNumber` calls.

## Failure handling

- Point the endpoint at an unreachable host: each health row reports the network/CORS message and the page stays usable.
- Use an endpoint that does not expose the `arc` namespace: the `arc_getVersion` row is `failed` while the other three pass.

## Address inspector

- A funded testnet address: balance matches the explorer to 6 decimals.
- The nonce matches the explorer's transaction count.
- A contract address reports `Contract, N bytes of code`.
- Invalid input (too short, missing `0x`) returns the validation message without sending a request.

## Transaction inspector

- A successful transaction hash: status `success`, block, from/to, gas used, effective gas price and fee paid are filled, and the fee equals gas used × effective gas price.
- A random 32-byte hash returns “No transaction or receipt returned”.
- A pending or blocklisted-revert transaction (if one can be produced) shows `no receipt` and the note about missing receipts.

## Gas and fee estimator

- The summary shows `gas × gasPrice` for 21,000 gas in USDC and in wei.
- `eth_estimateGas` for a plain transfer from an address that holds USDC returns 21,000.
- An estimate for a contract call returns a larger number and the fee follows it.
- Leaving both `to` and `data` empty returns the validation message.

## Manual request

- `eth_getBlockByNumber` with `["latest", false]` returns a block and appears in the log.
- Invalid JSON in the params field shows the parse error and sends nothing.
