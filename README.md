# crypto-lab

A local sandbox for learning how crypto tokens, wallets and token scams work.
It runs on your machine. The local methods need no account, no key and no real
money.

> **Testnet and local chain only.** Nothing here goes to mainnet. The malicious
> contracts are labelled samples, like a virus sample in a security course.

## What is inside

| Folder | What it does |
|---|---|
| `crypto-lab/wallet/` | Shows the wallet pipeline offline: mnemonic -> key -> address -> sign -> verify |
| `crypto-lab/token/` | An ERC-20 token, a deploy script for Sepolia or a local chain, and a send script |
| `crypto-lab/scam-lab/` | Malicious sample contracts, a risk scanner, and reproductions of the TRON permission trap, the honeypot and the flash-and-vanish trick |
| `crypto-lab/scripts/` | The one-command demo runner |

The full guide, with every method and troubleshooting, is in
[crypto-lab/README.md](crypto-lab/README.md).

To put a page, the token or a small server on the internet, read
[HOSTING.md](HOSTING.md). It covers GitHub Pages, Vercel, Render and a Sepolia
deploy. The vanish panel stays local.

## Before you start

- Node.js 22 or newer, and npm.
- A terminal.
- Internet for `npm install`.
- No wallet and no real money for the local methods.

## Quick start

```bash
cd crypto-lab
npm install
npm test
```

`npm test` checks the wallet demo, the source scanner and the token compile.

Then try the offline methods:

```bash
npm run wallet          # wallet demo, no network
npm run detect          # risk-scan the sample contracts
npm run compile         # compile the token, no key needed
npm run demo            # start the node, run both scam demos, stop the node
npm run vanish          # local node needed: a balance appears, then vanishes
```

`npm run demo` takes about 20 seconds. It needs no key, no faucet and no
internet after install. It starts its own local node and stops it at the end.

## All methods

| Method | Command | Needs |
|---|---|---|
| Wallet pipeline | `npm run wallet` | Nothing |
| Compile the token | `npm run compile` | Nothing |
| Source risk scan | `npm run detect` | Nothing |
| Address risk scan | `npm run detect:addr -- 0xTOKEN` | Internet |
| Local chain | `npm run local:node` | Nothing |
| Deploy to the local chain | `npm run local:deploy` | Local node |
| Deploy to Sepolia | `npm run deploy` | `.env`, test ETH |
| Send FUN | `npm run send -- 0xTO 100` | Node or `.env`, deployment |
| Permission trap | `npm run trap` | Local node |
| Honeypot | `npm run honeypot` | Local node |
| Flash and vanish | `npm run vanish` | Local node |
| Vanish admin panel (set the timer) | `npm run vanish:admin` | Local node |
| Both scam demos | `npm run demo` | Nothing |
| Test suite | `npm test` | Nothing |

## Deploy the token on a local chain (no faucet)

Terminal 1:

```bash
cd crypto-lab
npm run local:node
```

Terminal 2:

```bash
cd crypto-lab
node token/deploy.mjs --local
node token/send.mjs --local 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 1000
```

The local chain has 20 accounts, each with 10,000 fake ETH. Nothing leaves your
machine.

## Deploy the token on Sepolia

1. Make a new throwaway account in MetaMask.
2. Get free test ETH from <https://sepoliafaucet.com>.
3. Copy the private key and a Sepolia RPC URL into `crypto-lab/.env`.
4. Run the deploy script.

```bash
cd crypto-lab
cp .env.example .env      # fill in SEPOLIA_RPC_URL and PRIVATE_KEY
node token/deploy.mjs
```

The script refuses any chain that is not Sepolia or the local chain.

## Reproduce the permission trap and the honeypot

```bash
cd crypto-lab
npm run demo
```

This starts a local node, runs both demos, and stops the node. If a local node is
already running, it uses that node and leaves it up.

The transfer fails with this reason, and the balance cannot move:

```text
PERMISSION_DENIED: owner permission for this account is held by 0x... - your key cannot sign for it
```

`Ctrl+C` stops the node that the command started, prints a cancelled message
and exits with code `130`.

## Scan a token by address

```bash
cd crypto-lab
node scam-lab/detect.mjs --address 0xdAC17F958D2ee523a2206206994597C13D831ec7 --chain ethereum
```

This uses the chain, GoPlus and DexScreener. It needs internet. It is a signal,
not a verdict.

## Safety rules

1. Testnet and local chains only.
2. Never deploy `scam-lab/contracts/Honeypot.sol` anywhere.
3. Never send keys or `.env` files to anyone. `.env` is in `.gitignore`.
4. The samples exist to be read and detected, not used.
