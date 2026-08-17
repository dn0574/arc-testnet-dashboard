# Arc Testnet Dashboard

A small, dependency-free browser dashboard for researching Arc Testnet RPC health.

## What it does

The dashboard calls standard JSON-RPC methods directly from the browser and displays:

- Arc Testnet chain ID
- latest block number
- gas price
- network health / RPC latency
- a timestamped raw RPC response log

It also includes an optional Arc-specific RPC check for `arc_getVersion` when the connected endpoint exposes the `arc` namespace.

## Why I built it

This is an independent community research and QA project. The goal is to make Arc Testnet behavior easy to inspect without installing a full node.

The project is intentionally small and transparent: the browser sends standard JSON-RPC requests directly to the configured endpoint, and no private keys or wallet credentials are required.

## Arc Testnet

- Chain ID: `5042002`
- RPC: `https://rpc.testnet.arc.network`
- Explorer: https://testnet.arcscan.app

Arc's official node repository describes Arc as an open, EVM-compatible Layer-1 and documents standard Ethereum JSON-RPC plus an Arc-specific RPC namespace.

## Run

No build step is required.

Open:

```text
src/index.html
```

or serve the repository locally:

```bash
python -m http.server 8080
```

Then open:

```text
http://localhost:8080/src/
```

## QA scenarios

1. Load the dashboard.
2. Confirm the chain ID is `5042002`.
3. Confirm a latest block is returned.
4. Refresh and verify the block height changes over time.
5. Compare RPC latency across repeated requests.
6. Use the "Raw RPC" panel to inspect the returned JSON.
7. If using an endpoint that exposes the Arc namespace, check `arc_getVersion`.

## Limitations

- Browser CORS policy can prevent some public RPC endpoints from being queried directly.
- This dashboard does not sign or submit transactions.
- It does not request private keys.
- Live values are intentionally fetched at runtime rather than hard-coded.

## References

- Arc node: https://github.com/circlefin/arc-node
- Arc node running guide: https://github.com/circlefin/arc-node/blob/main/docs/running-an-arc-node.md
- Arc Testnet explorer: https://testnet.arcscan.app

## Disclaimer

Independent community research/QA project. Not an official Circle or Arc product.
