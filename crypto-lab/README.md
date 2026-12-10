# crypto-lab

A local, offline sandbox for learning how crypto tokens, wallets and **token scams**
actually work. Built for a CS student. It runs on your own machine.

> **Testnet and local chains only.** Nothing here is designed for mainnet.
> Every malicious contract is a labelled sample, like a virus sample in a
> security course. Never show it to another person as real money.

To put a page, the token or a small server on the internet, read
[../HOSTING.md](../HOSTING.md). The vanish panel stays local.

## Contents

1. [Setup](#1-setup)
2. [All commands](#2-all-commands)
3. [Wallet demo](#3-wallet-demo)
4. [Your own token](#4-your-own-token)
5. [Risk scanner](#5-risk-scanner)
6. [Scam demos](#6-scam-demos)
7. [Tests](#7-tests)
8. [Troubleshooting](#8-troubleshooting)
9. [Questions beginners ask](#9-questions-beginners-ask)
10. [Rules of the lab](#10-rules-of-the-lab)

## Layout

```text
crypto-lab/
├── wallet/wallet-demo.mjs              # mnemonic -> key -> sign -> verify
├── token/MyFunToken.sol                # honest ERC-20 for testnets
├── token/compile.mjs                   # compile step, no network
├── token/deploy.mjs                    # deploy to Sepolia or a local chain
├── token/send.mjs                      # send FUN tokens
├── scam-lab/contracts/Honeypot.sol     # malicious sample, read only
├── scam-lab/contracts/PermissionTrapToken.sol
├── scam-lab/contracts/VanishingToken.sol  # owner writes and removes a balance
├── scam-lab/permission-trap/reproduce.mjs
├── scam-lab/honeypot/reproduce.mjs
├── scam-lab/vanish/reproduce.mjs        # the "flash and vanish" demo
├── scam-lab/vanish/admin.mjs            # local panel; you set the vanish timer
├── scam-lab/vanish/lib.mjs              # shared compile step and chain check
├── scam-lab/detect.mjs                 # source scanner + address scanner entry
├── scam-lab/address-scan.mjs           # on-chain + API address scanner
├── scripts/demo.mjs                    # one command for both scam demos
├── hardhat.config.cjs                  # local chain settings
├── .env.example                        # copy to .env for Sepolia
└── package.json
```

## 1. Setup

### What you need

- **Node.js 22 or newer** and npm. Hardhat needs Node.js 22 to run its local node. Node.js 22 LTS is a good choice.
- A terminal.
- Internet for `npm install`.
- No account, no wallet and no real money for the local methods.

After install, these methods work without internet:

- wallet demo
- compile check
- local chain, local deploy and local send
- both scam demos with `npm run demo`
- source scanner
- tests

These methods need internet:

- Sepolia deploy and send
- permission trap on a public testnet
- address scanner, because it calls GoPlus and DexScreener

### Install

Run these commands from the repository root:

```bash
cd crypto-lab
npm install
```

`npm install` reads `package.json` and installs `ethers`, `solc` and Hardhat.

If you want the exact versions from `package-lock.json`, use:

```bash
npm ci
```

Use `npm install` for a normal first setup. Use `npm ci` when you want a clean,
repeatable install.

### Check the install

```bash
npm run wallet      # offline wallet demo
npm run compile     # compile the token, no key
npm test            # wallet + scanner + compile
```

All three must pass before you try the network methods.

### Make the `.env` file (only for Sepolia and public testnets)

Local methods do not need `.env`.

```bash
cp .env.example .env
```

Then edit `.env`:

```dotenv
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
PRIVATE_KEY=0x...
```

- `SEPOLIA_RPC_URL` is the Sepolia node address.
- `PRIVATE_KEY` is a throwaway testnet key. It must start with `0x` and have
  64 hex characters after `0x`.
- Never use a key that holds real money.
- `.env` is in `.gitignore`. Never commit it.

On Windows, use `copy .env.example .env` instead of `cp`.

### Folder for saved deployments

`token/deploy.mjs` writes the last local or Sepolia deployment to
`token/deployments/<chainId>.json`. `token/send.mjs` reads that file, so you do
not paste the contract address each time.

That folder is in `.gitignore`, because a local chain starts fresh each time.

## 2. All commands

Run every command from `crypto-lab/`.

| Command | What it does | Needs |
|---|---|---|
| `npm run wallet` | Shows mnemonic, key, address, sign and verify | Nothing |
| `npm run compile` | Compiles `MyFunToken.sol` | Nothing |
| `npm test` | Wallet + source scan + compile check + scanner scores + contract tests | Nothing |
| `npm run test:contracts` | Hardhat tests for MyFunToken and the three sample contracts | Nothing |
| `npm run detect` | Scans the sample contracts and `token/` | Nothing |
| `npm run detect:addr -- 0xTOKEN` | Scores a live token by address | Internet |
| `npm run deploy` | Deploys FUN to Sepolia | `.env`, test ETH |
| `npm run local:node` | Starts the local chain and keeps it running | Nothing |
| `npm run local:node:lan` | Starts the local chain on your Wi-Fi (for a phone) | Nothing |
| `npm run local:deploy` | Deploys FUN to the local chain | Local node |
| `npm run send -- 0xTO 100` | Sends FUN on Sepolia | `.env`, deployment file |
| `npm run trap` | Runs the permission trap on the local chain | Local node |
| `npm run honeypot` | Runs the honeypot on the local chain | Local node |
| `npm run vanish` | Shows a balance appear, then vanish, on the local chain | Local node |
| `npm run vanish:admin` | Opens a local panel where you set the vanish timer | Local node |
| `npm run demo` | Starts a node, runs both scam demos, stops the node | Nothing |

For npm scripts, put `--` before flags that belong to the script:

```bash
npm run detect:addr -- 0xdAC17F958D2ee523a2206206994597C13D831ec7 --chain ethereum
npm run send -- 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 1000
```

You can also call the files directly with `node`. That is useful when a command
has many flags:

```bash
node scam-lab/detect.mjs --address 0xTOKEN --chain bsc --json
```

## 3. Wallet demo

```bash
cd crypto-lab
npm run wallet
```

This is the pipeline behind a wallet such as Trust Wallet or MetaMask:

```text
random numbers -> BIP-39 words -> BIP-32/44 key derivation -> secp256k1
-> address -> sign -> verify
```

The demo:

1. Makes a 12-word mnemonic.
2. Derives three accounts: `m/44'/60'/0'/0/0`, `/1` and `/2`.
3. Restores the same wallet from the words.
4. Signs a message.
5. Verifies the signature.
6. Changes the message and shows that verification fails.

**A wallet is a key manager, not a vault.** The coins live on the chain. The
seed phrase controls the keys.

## 4. Your own token

`token/MyFunToken.sol` is a small ERC-20. Name: `MyFunToken`. Symbol: `FUN`.
Decimals: 18. The constructor makes the full supply for the deployer.

### 4.1 Compile only

```bash
cd crypto-lab
node token/deploy.mjs --dry-run
```

This compiles the contract and stops before any network call. It needs no key
and no node.

### 4.2 Method A — local chain (no faucet, no key)

A local chain is a test blockchain on your computer. It has fake ETH in every
account. Nothing leaves your machine.

**Terminal 1 — start the chain:**

```bash
cd crypto-lab
npm run local:node
```

You can also use `npx hardhat node`. Keep this terminal open.

The node prints 20 accounts, each with 10,000 fake ETH, at
`http://127.0.0.1:8545`, chain id `31337`.

The first two accounts are:

| Account | Address |
|---|---|
| #0 (deployer) | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| #1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |

**Terminal 2 — deploy and send:**

```bash
cd crypto-lab
node token/deploy.mjs --local
node token/send.mjs --local 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 1000
node token/send.mjs --local 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC 250
```

The deploy script prints the contract address and saves it to
`token/deployments/31337.json`. The send script reads that file.

To use a different supply:

```bash
node token/deploy.mjs --local 5000000
```

To send a token that you deployed outside this lab:

```bash
node token/send.mjs --local 0xReceiver 1000 --token 0xYourContract
```

To reset the local chain, stop the node with `Ctrl+C`, then start it again. The
chain starts empty. Deploy the token again after a reset.

### 4.3 Method B — Sepolia testnet

Sepolia is a public test network. Its ETH is free and has no value.

**Step 1 — compile check:**

```bash
node token/deploy.mjs --dry-run
```

**Step 2 — make a throwaway wallet and get test ETH:**

1. In MetaMask, make a **new account**. Do not use your main wallet.
2. Open <https://sepoliafaucet.com> or the Alchemy Sepolia faucet.
3. Paste the new address and ask for test ETH.
4. In MetaMask, open the account menu -> **Account details** ->
   **Show private key**. Copy the key.
5. Use the public RPC `https://ethereum-sepolia-rpc.publicnode.com`, or make
   your own RPC URL at Alchemy.

**Step 3 — put the values in `crypto-lab/.env`:**

```bash
cd crypto-lab
cp .env.example .env
```

Edit the file and fill in `SEPOLIA_RPC_URL` and `PRIVATE_KEY`.

**Step 4 — deploy:**

```bash
node token/deploy.mjs
```

The default supply is 1,000,000 FUN. For a different supply:

```bash
node token/deploy.mjs 5000000
```

The script refuses any chain that is not Sepolia or the local chain. It prints
the transaction hash, the contract address and an explorer link.

**Step 5 — import the token in MetaMask:**

1. Switch MetaMask to Sepolia.
2. Choose **Import tokens**.
3. Paste the contract address.

You hold the full supply.

**Step 6 — send some tokens:**

Use the script:

```bash
node token/send.mjs 0xReceiverAddress 100
```

Or use MetaMask: choose the FUN token, press **Send**, paste a second account of
yours, and send 100 FUN.

The send script needs `token/deployments/11155111.json`. The deploy script writes
it. If you deployed in Remix, pass the address:

```bash
node token/send.mjs 0xReceiverAddress 100 --token 0xYourContract
```

### 4.4 Method C — Remix in the browser (no script)

1. Open <https://remix.ethereum.org>.
2. Create a file and paste `token/MyFunToken.sol`.
3. Compile with Solidity `0.8.24` or newer.
4. Open **Deploy & Run**.
5. Set **Environment** to **Injected Provider - MetaMask**.
6. Switch MetaMask to Sepolia.
7. Deploy with `initialSupply = 1000000`.

Remix makes a temporary wallet if you do not want to use MetaMask. That wallet
is fine for a first test, but it may not keep the key between sessions.

### 4.5 Other local tools

- **Anvil (Foundry):** start `anvil`, then deploy to `http://127.0.0.1:8545`
  with a prefunded dev account.
- **Hardhat:** `npm run local:node` is the method used in this lab.
- **Solana devnet (optional, not part of this repo):**

```bash
solana config set --url devnet
solana-keygen new && solana airdrop 2
spl-token create-token
spl-token create-account <MINT>
spl-token mint <MINT> 1000000
```

The Solana commands need the Solana CLI. They are here only to show the same
idea on another chain.

## 5. Risk scanner

`scam-lab/detect.mjs` has two modes: source mode and address mode.

### 5.1 Source mode

Scan the bundled samples:

```bash
cd crypto-lab
npm run detect
```

Scan one file:

```bash
node scam-lab/detect.mjs token/MyFunToken.sol
```

Show help:

```bash
node scam-lab/detect.mjs --help
```

The scanner reads Solidity source text and looks for known dangerous patterns:

- a trading switch the owner controls
- `transfer()` that returns `false` without moving tokens
- blacklist and whitelist powers
- owner-only mint with no cap
- permission override
- owner-set-balance: an owner check and a balance write in the same function
- burn-from-anyone: a holder's balance is set to zero
- `selfdestruct`
- `delegatecall`
- transfer caps
- pause and fee setters
- impersonation of USDT, USDC or BTC

Expected result for the bundled files:

| File | Score | Label |
|---|---|---|
| `Honeypot.sol` | 100/100 | HIGH RISK |
| `PermissionTrapToken.sol` | 60/100 | HIGH RISK |
| `VanishingToken.sol` | 60/100 | HIGH RISK |
| `MyFunToken.sol` | 30/100 | SUSPICIOUS |

`MyFunToken.sol` gets a HIGH finding for its owner-only `mint`. That is the
lesson: a "legit" token can still have deployer powers. The scanner sees
capability, not intent.

`npm run test:detect` checks that these four scores do not change. It also
checks that each sample still gets its main findings. CI runs it on every push,
so a quiet change to a rule or a sample fails the build.

This is a linter, not an audit. It does not read bytecode, permissions or
liquidity.

On-chain checks the scanner cannot do:

- **Etherscan / Solscan** - verified source, mint authority, owner renouncement.
- **Tronscan -> Permissions** - who really controls the account.
- **GoPlus Security** / **Token Sniffer** - automated honeypot simulation.
- **RugCheck** (Solana) - mint/freeze authority, LP lock, holder concentration.
- **DexScreener** - liquidity vs. your balance: can you actually exit?

### 5.2 Address mode — score a token with no source code

You often have an address and nothing else. This mode reads three sources:

| Source | What it gives |
|---|---|
| The chain (RPC) | Is it a contract, name, symbol, supply, owner address |
| GoPlus Security API | Honeypot test, taxes, owner powers |
| DexScreener API | Liquidity, 24h volume, price, pair age |

Usage:

```bash
cd crypto-lab
node scam-lab/detect.mjs --address 0xTOKEN
node scam-lab/detect.mjs --address 0xTOKEN --chain bsc
node scam-lab/detect.mjs --address 0xTOKEN --chain ethereum --json
```

With npm, add `--` before the flags:

```bash
npm run detect:addr -- 0xdAC17F958D2ee523a2206206994597C13D831ec7 --chain ethereum
```

Chains: `ethereum` (default), `bsc`, `polygon`, `arbitrum`, `base`, `optimism`,
`avalanche`, `local`.

Flags:

| Flag | Meaning |
|---|---|
| `--address 0x...` | Token contract address. Required. |
| `--chain NAME` | Chain to read. Default `ethereum`. |
| `--rpc URL` | Use your own RPC node. |
| `--json` | Print machine-readable JSON. |

What it checks:

- **Not a contract** — no code at the address, so it is not a token.
- **Honeypot** — GoPlus tries a buy and a sell; a failed sell is the red flag.
- **Owner powers** — set balance, blacklist, pause, mint, take back ownership,
  upgradeable proxy.
- **Taxes** — buy and sell tax. 30% or more on sell is a high-risk finding.
- **Impersonation** — symbol `USDT`/`USDC`/`BTC` at a non-canonical address.
- **Liquidity** — very small liquidity means you cannot exit at a fair price.
- **Holder concentration** — one holder with 50% or more of supply.
- **Pair age** — a pair less than 3 days old is a common rug pull.

Exit codes:

- `0` = not high risk
- `2` = high risk
- `1` = bad input

`--json` prints the same data as JSON, so another script can read it.

Example output for real USDT on Ethereum:

```text
  CONTRACT (from the chain)
    name        Tether USD
    symbol      USDT
    supply      80,281,603,379.93
    owner       0xC6CDE...A828

  FINDINGS  -  score 100/100  HIGH RISK
    HIGH   OWNER-SET-BALANCE
    HIGH   BLACKLIST
    MEDIUM MINTABLE
```

That is correct for USDT, not a bug. Tether can freeze and change balances. The
score measures **power the owner holds**, not intent. A score of 0 only means
the public data shows no known-bad signal.

If an API is down or rate-limits you, the report lists it under
`COULD NOT CHECK` and still shows the parts that worked.

## 6. Scam demos

Five patterns cover most fake-crypto stories:

| Pattern | Tell |
|---|---|
| **Honeypot** | You can buy, you cannot sell. `transfer` reverts or silently fails. |
| **Impersonation token** | Named "Tether USD"/symbol "USDT" at an address that is not the real one. |
| **Unsolicited airdrop** | Tokens you never bought, often with a URL in the name. Interacting can mean signing an approval. |
| **Permission trap (TRON)** | Real balance, but the owner permission belongs to someone else. Tronscan -> *Permissions*. |
| **Rug pull** | Real pool, then liquidity is removed, or the owner mints and dumps. |

`Honeypot.sol` contains working versions of five traps as code you can read.
`detect.mjs` then catches them. Writing the detector is the actual skill.

### 6.1 One command for the teacher

```bash
cd crypto-lab
npm run demo
```

The command:

1. Checks port `8545`.
2. Starts a local Hardhat node if none is running.
3. Runs the permission-trap demo.
4. Runs the honeypot demo.
5. Stops the node that it started.
6. Prints `DONE`.

It takes about 20 seconds. It needs no key, no faucet and no internet.

If a local node is already running on chain id `31337`, the command uses it and
leaves it running. If another program uses port `8545` with a different chain
id, the command stops and tells you.

`Ctrl+C` is safe. It stops the node, prints
`DEMO CANCELLED - stopped by Ctrl+C.` and exits with code `130`. A normal
`SIGTERM` exits with code `143`.

If a demo fails, the node is still stopped. If the node does not stop, the
command prints an error and exits with code `1`.

### 6.2 Permission trap

The scam: a wallet shows a real balance, but another key holds the **owner
permission**, so the holder cannot spend it.

On TRON, an account has permissions, and `AccountPermissionUpdate` can give the
owner permission to another key. EVM chains have no account permissions. The
sample contract copies the same power: a token owner can move a holder's
balance. The lesson works on every EVM chain.

#### Local method

Terminal 1:

```bash
cd crypto-lab
npm run local:node
```

Terminal 2:

```bash
cd crypto-lab
npm run trap
```

Or call the file directly:

```bash
node scam-lab/permission-trap/reproduce.mjs
```

This needs no key and no faucet. It uses the public Hardhat account #0.

#### Public testnet method

You need a throwaway key with free test gas.

Put the key in `crypto-lab/.env` as `PRIVATE_KEY`, or pass it with `--key 0x...`.

| Chain | Command |
|---|---|
| Sepolia | `node scam-lab/permission-trap/reproduce.mjs --chain sepolia` |
| BNB testnet | `node scam-lab/permission-trap/reproduce.mjs --chain bsc-testnet` |
| Polygon Amoy | `node scam-lab/permission-trap/reproduce.mjs --chain polygon-amoy` |
| Arbitrum Sepolia | `node scam-lab/permission-trap/reproduce.mjs --chain arbitrum-sepolia` |
| Base Sepolia | `node scam-lab/permission-trap/reproduce.mjs --chain base-sepolia` |
| OP Sepolia | `node scam-lab/permission-trap/reproduce.mjs --chain optimism-sepolia` |

Faucets:

| Chain | Faucet |
|---|---|
| Sepolia | <https://sepoliafaucet.com> |
| BNB testnet | <https://www.bnbchain.org/en/testnet-faucet> |
| Polygon Amoy | <https://faucet.polygon.technology> |
| Arbitrum Sepolia | <https://faucet.arbitrum.io> |
| Base Sepolia | <https://portal.cdp.coinbase.com/products/faucet> |
| OP Sepolia | <https://app.optimism.io/faucet> |

Use your own RPC:

```bash
node scam-lab/permission-trap/reproduce.mjs --chain sepolia --rpc https://my-node
```

Pass a key for this run only:

```bash
node scam-lab/permission-trap/reproduce.mjs --chain sepolia --key 0x...
```

The script refuses mainnets by name and by chain id. It prints the faucet link
if the account has no test gas.

The demo does seven steps:

1. The scammer deploys a fake USDT token.
2. The scammer credits the victim with 3,028.373022 USDT.
3. The scammer keeps the owner permission for the victim's address.
4. The victim tries a transfer. It reverts.
5. The scammer sends 1 test ETH "for gas". The transfer still reverts.
6. The victim sends a real transaction. Status is `0` and gas is spent.
7. The permission holder moves the full balance out.

You will see:

```text
TRANSFER FAILED - REVERT REASON
PERMISSION_DENIED: owner permission for this account is held by 0xf39F...2266
- your key cannot sign for it

tx status: 0  (0 = failed)
gas used : 40912
3028.373022 USDT still sits there.
```

That is the whole scam. The balance is real. The permission is not yours.
Adding gas cannot change it.

### 6.3 Honeypot

The honeypot lets the victim buy, then blocks the sell. `transfer()` returns
`false`, the transaction status is `1`, and the balance does not move. Many
wallets show no error, so the swap looks done.

Local only:

```bash
cd crypto-lab
npm run local:node
```

In a second terminal:

```bash
cd crypto-lab
npm run honeypot
```

Or:

```bash
node scam-lab/honeypot/reproduce.mjs
```

The demo shows:

1. The owner deploys a fake "Totally Real USD" token with symbol `USDT`.
2. Trading is turned on.
3. The victim buys 500.
4. The owner sends 1 fake ETH for gas.
5. The victim sells 100. `transfer()` returns `false`; the status is `1`; the
   balance stays at 500.
6. The victim tries to sell 1,500 at once. The cap is 1,000, so it reverts.
7. The owner freezes the victim. Every transfer now reverts.
8. The owner mints 1,000,000 more tokens and can dump them.

The script refuses every network except the local chain, because
`Honeypot.sol` is a sample and must not go on a public network.

### 6.4 Flash and vanish

This demo shows the mechanism behind "crypto flashing" with real code: a
balance appears, you look at it, then it goes away. It runs on the local chain
only. It needs no faucet and no real money.

```bash
cd crypto-lab
npm run local:node      # terminal 1
npm run vanish          # terminal 2
```

To watch your own phone, pass its address and import the token there:

```bash
node scam-lab/vanish/reproduce.mjs --to 0xYourPhoneAddress
```

The script:

1. Deploys `VanishingToken` with symbol `FUN`.
2. Writes 3,000 FUN to the target address. No ETH moves. The wallet shows 3,000.
3. Waits 10 seconds, so you can look at the screen.
4. Sets that balance back to zero. The holder signs nothing.

That is the whole illusion. The token owner can write and erase the balance.
The holder cannot stop it. So the balance is a number in a contract, not money.

Useful flags:

| Flag | Meaning |
|---|---|
| `--to 0x...` | Target address. Default is a random address. |
| `--wait 5` | Seconds to show the balance. Default `10`. |

#### Admin panel (you set the timer)

The script uses one fixed wait. The panel lets you set the time by hand and
watch the countdown. It also has a **Vanish now** button.

```bash
cd crypto-lab
npm run local:node      # terminal 1
npm run vanish:admin    # terminal 2
```

Open <http://127.0.0.1:8787>. The panel asks for a password first. It prints the
password in terminal 2. To choose your own password, set `ADMIN_PASSWORD`:

```bash
ADMIN_PASSWORD=mycode npm run vanish:admin
```

1. Type the password from terminal 2.
2. Type the target address, or leave it empty for a random address.
3. Set the time in seconds, minutes, hours or days. The maximum is 20 days.
4. Click **Deploy token and flash**.
5. Import the token address in the wallet.
6. The balance goes to zero when the timer ends. Or click **Vanish now**.

The timer runs inside the panel. Keep the panel and the local node open. If you
close them, the balance stays on the local chain until you restart the node.
A new run erases the old balance first.

The panel listens on `127.0.0.1` by default. It refuses any chain that is not
`31337`. Nothing is real money.

#### Use the panel on a phone (same Wi-Fi)

The phone must reach both the local node and the panel. Use `--lan` on both:

```bash
cd crypto-lab
npm run local:node:lan             # terminal 1
npm run vanish:admin -- --lan      # terminal 2
```

Terminal 2 prints a `Phone:` address, for example `http://192.168.1.20:8787`.

1. Put the phone and the computer on the same Wi-Fi. Turn off mobile data.
2. Open the `Phone:` address in the phone browser.
3. Type the password from terminal 2.
4. Take the phone wallet address, and type it in the panel as the target address.
5. Click **Deploy token and flash**.
6. In the phone wallet, add a network:

| Field | Value |
|---|---|
| RPC URL | `http://192.168.1.20:8545` |
| Chain ID | `31337` |
| Currency | ETH |

7. Import the token address that the panel shows, for example `0xAbC...123`.

Use the same IP address for the panel and the RPC URL. The fake balance then
appears on the phone. It goes to zero when the timer ends.

If the address does not load, turn on airplane mode and use Wi-Fi only. Anyone
on that Wi-Fi who knows the password can open the panel. Use this at home or in
class only.

This is a labelled lesson, not a trick on a person. Tell anyone who watches that
it is a local demo. Show it to a person as real money and it is fraud.

`Honeypot.sol` and `VanishingToken.sol` are samples. The scripts refuse every
chain except the local chain.

### 6.5 What to show the teacher

1. Run `npm run demo`. It starts and stops its own node.
2. Point at the permission-trap revert reason: the victim's key is not the owner
   key.
3. Point at step 5: 1 test ETH arrived, and the transfer still failed.
4. Point at step 7: the permission holder moved the full balance.
5. Point at the honeypot step 5: status `1`, but the balance did not move.
6. Run `npm run vanish` and point out that the owner, not the holder, writes
   and removes the balance.
7. Open `npm run vanish:admin`, type the password from the terminal, and show
   that the timer and the erase are two clicks, not a real balance.
8. Then run the address scanner on a real token:
   `node scam-lab/detect.mjs --address 0xdAC17F958D2ee523a2206206994597C13D831ec7`

All of it is testnet or local. No real money is involved.

## 7. Tests

```bash
cd crypto-lab
npm test
```

`npm test` runs:

1. `wallet/wallet-demo.mjs`
2. `scam-lab/detect.mjs` in source mode
3. `token/deploy.mjs --dry-run`
4. `scam-lab/detect.test.mjs` — the scanner scores
5. `npx hardhat test` — contract tests for MyFunToken and the three sample
   contracts

To run only the contract tests:

```bash
npm run test:contracts
```

To run only the scanner scores:

```bash
npm run test:detect
```

It needs no node, no key and no internet. It does not run the two scam demos;
use `npm run demo` for those.

## 8. Troubleshooting

### `npm: command not found`

Install Node.js 22 or newer from <https://nodejs.org>. Then open a new terminal
and run `node -v` and `npm -v`.

### `Cannot find package 'ethers'` or `Cannot find module`

You are in the wrong folder, or dependencies are missing.

```bash
cd crypto-lab
npm install
```

Run commands from `crypto-lab/`, not from the repository root.

### Port 8545 is already in use

Find the process:

```bash
# macOS / Linux
lsof -i :8545
```

```bat
:: Windows
netstat -ano | findstr :8545
```

Stop that process, then try again. `npm run demo` refuses a node with a chain id
that is not `31337`.

### `The local node stopped early`

The Hardhat node failed to start. Run it directly to see the full error:

```bash
cd crypto-lab
npx hardhat node
```

The common cause is a missing `npm install`.

### `The local node did not start in 60 seconds`

Check that port `8545` is free and that `npx hardhat node` works alone. A slow
first start can also be caused by npm trying to download Hardhat. Run
`npm install` first.

### `ECONNREFUSED` or `no chain at http://127.0.0.1:8545`

The local node is not running. Start it in another terminal:

```bash
cd crypto-lab
npm run local:node
```

### `wrong network` or `chain id ... expected ...`

The RPC points to another chain. For Sepolia, use chain id `11155111`. For the
local chain, use `31337`. Check `SEPOLIA_RPC_URL` and the `--chain` flag.

### `no ETH for gas`

- Local: restart the node and use account #0. The local chain starts fresh.
- Sepolia: get test ETH from a faucet.
- Other testnets: the trap script prints the faucet link.

### `missing configuration`

`token/deploy.mjs` and `token/send.mjs` need `SEPOLIA_RPC_URL` and `PRIVATE_KEY`
in `crypto-lab/.env` for Sepolia. Local mode uses the public Hardhat key.

Check that `.env` is in `crypto-lab/`, not in the repository root.

### `invalid private key`

The key must be `0x` plus 64 hex characters. Copy it again from MetaMask. Do not
add spaces or quotes. Use a throwaway testnet account.

### The address scanner says `COULD NOT CHECK`

GoPlus or DexScreener may be down or rate-limited. The on-chain part still
works. Try again later. This is a public API, not a promise.

### `npm run demo` was interrupted

`Ctrl+C` is safe. The command stops its node, prints `DEMO CANCELLED` and exits
with code `130`. If you see `the local node is still running`, stop it with
`Ctrl+C` in its terminal, or find the process on port `8545`.

### I reset the local chain and `send` fails

A new local chain has no token contract. Deploy again:

```bash
node token/deploy.mjs --local
```

Then send.

## 9. Questions beginners ask

### MetaMask or Remix? Do I need both?

They do different jobs. You do not need both to start.

| Tool | What it is | What it does | Cost |
|---|---|---|---|
| **Remix** | A code editor that runs in your browser | Write, compile and deploy a contract. It can make a temporary wallet for you. | Free |
| **MetaMask** | A wallet, as a browser extension or phone app | Holds your key and signs transactions. Shows your tokens and balances. | Free |

Use **Remix alone** to learn and deploy your first token. It makes a throwaway
wallet in the browser, so no install is needed.

Use **MetaMask** when you want a wallet that keeps its key between sessions and
talks to websites. The scripts in this lab use a private key from `.env`. That
is the same idea as MetaMask, without the app.

Both are free. You never pay to install them. You only pay **gas** on a real
chain; on a testnet the gas is free test money.

Which one for what:

1. First token, in the browser: Remix. See section 4.4.
2. Repeatable deploy from a script: this lab, or MetaMask plus a deploy site.
3. Holding and sending tokens like a normal user: MetaMask.
4. Learning what a key is: `npm run wallet`, then read the output.

### Testnet vs real blockchain

| | Testnet (Sepolia, BNB testnet) | Real chain (mainnet) |
|---|---|---|
| Money | Free test coins from a faucet | Real money |
| Value | None | Real |
| Who can see it | Anyone | Anyone |
| Cost of a mistake | Nothing | You lose the money |
| Explorer | sepolia.etherscan.io | etherscan.io |
| Use for | Learning, testing, demos | Real users and real value |

The code is the same. The network is different. A token you deploy on Sepolia is
not on Ethereum mainnet, and nobody can sell it for money.

The **local chain** in this lab is a third case. It runs on your computer, has
no internet, and starts empty every time. It is the safest place to test.

### What is "crypto flashing"?

"Flashing" is a claim that a tool can put a fake balance in a wallet, or send a
fake transaction that looks real for a short time. People sell this as a
"software" or a "license".

It is not a feature of any blockchain. It is a scam with two common forms:

1. **A fake screen.** A modified app or a screenshot shows a big balance. The
   chain has no such balance. The tool is malware, and it usually steals the
   seed phrase you type into it.
2. **A stuck transaction.** A transaction is broadcast but never confirmed, so
   one wallet shows it as pending. It never becomes real money, and it can be
   replaced or dropped.

There is no way to make a real chain show a balance that does not exist. Every
node checks the same rules. A balance is the result of transactions that other
computers verified.

What this lab does instead is honest: a **labelled local simulation**. The
permission-trap token name says SAMPLE, the demo output says it is fake, the
chain is your own, and the README says it is fake. That is fine for a lesson.
Sending it to someone as if it were real is fraud.

### What does cryptography entail?

Cryptography is the maths and rules that keep secrets and prove facts. In this
lab you meet five parts:

| Part | What it does | Where you see it |
|---|---|---|
| **Random numbers** | Make keys that nobody can guess | `wallet/wallet-demo.mjs` makes a wallet |
| **Hashing** | Turn data into a short fixed fingerprint, one way only | Addresses and tx hashes |
| **Keys** | A private key signs; a public key checks | `PrivateKey`, `PRIVATE_KEY` in `.env` |
| **Digital signatures** | Prove you approved a message, without sharing the key | The wallet demo signs and verifies |
| **Encryption** | Hide data so only the key holder can read it | Not used here; wallets do not encrypt coins |

Two rules follow from this:

1. The private key **is** the money. If someone has it, they can sign.
2. A signature proves approval. Check what you sign, because a signature can give
   away a token allowance.

A hash is not encryption. You cannot turn a hash back into the data. A signature
is not encryption either. It proves a fact; it does not hide one.

## 10. Rules of the lab

1. Testnet and local chains only. No mainnet deployments.
2. Never deploy `Honeypot.sol` anywhere. It is a sample to read and detect.
3. Never send a "wallet" or a balance screenshot to someone as if it were real.
   That is not a prank, it is fraud. The tooling you would download for it is
   malware.
4. Your mnemonic is the wallet. Nothing here stores keys. Never commit `.env`
   and never share a private key.
