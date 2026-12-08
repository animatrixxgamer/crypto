# crypto-lab

A local sandbox for learning how crypto tokens, wallets and token scams work.
It runs on your machine. It needs no accounts and no real money.

> **Testnet and local chain only.** Nothing here goes to mainnet. The malicious
> contracts are labelled samples, like a virus sample in a security course.

## What is inside

| Folder | What it does |
|---|---|
| `crypto-lab/wallet/` | Shows the wallet pipeline offline: mnemonic → key → address → sign → verify |
| `crypto-lab/token/` | An ERC-20 token, a deploy script for Sepolia or a local chain, and a send script |
| `crypto-lab/scam-lab/` | Malicious sample contracts, a risk scanner, and a working reproduction of the TRON permission trap |

Full details are in [crypto-lab/README.md](crypto-lab/README.md).

## Quick start

```bash
cd crypto-lab
npm install

npm run wallet          # wallet demo, no network
npm run detect          # risk-scan the sample contracts
npm run compile         # compile the token, no key needed
```

### Deploy the token on a local chain (no faucet)

Terminal 1:

```bash
cd crypto-lab
npx hardhat node
```

Terminal 2:

```bash
cd crypto-lab
node token/deploy.mjs --local
node token/send.mjs --local 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 1000
```

### Deploy the token on Sepolia

```bash
cd crypto-lab
cp .env.example .env      # fill in SEPOLIA_RPC_URL and PRIVATE_KEY
node token/deploy.mjs
```

The script refuses any chain that is not Sepolia or the local chain.

### Reproduce the TRON permission trap

```bash
# terminal 1: npx hardhat node
# terminal 2:
node scam-lab/permission-trap/reproduce.mjs
```

The transfer fails with this reason, and the balance cannot move:

```
PERMISSION_DENIED: owner permission for this account is held by 0x… - your key cannot sign for it
```

## Safety rules

1. Testnet and local chains only.
2. Never deploy `scam-lab/contracts/Honeypot.sol` anywhere.
3. Never send keys or `.env` files to anyone. `.env` is in `.gitignore`.
4. The samples exist to be read and detected, not used.
