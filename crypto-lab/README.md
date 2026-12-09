# crypto-lab

A local, offline sandbox for learning how crypto tokens, wallets and **token scams**
actually work. Built for a CS student, runs entirely on your machine.

> **Testnet / educational only.** Nothing here is designed to be deployed to mainnet
> or shown to another person as if it were real money. Every fake contract is a
> labelled malware-style sample, like a virus sample in a security course.

## Layout

```
crypto-lab/
├── wallet/wallet-demo.mjs        # mnemonic -> derivation -> sign -> verify (offline)
├── token/MyFunToken.sol          # honest ERC-20 to deploy on a testnet
├── token/compile.mjs             # solc compile step
├── token/deploy.mjs              # compile + deploy (Sepolia or local chain)
├── token/send.mjs                # transfer tokens to any address
└── scam-lab/
    ├── contracts/Honeypot.sol    # deliberately malicious sample (do not deploy)
    ├── contracts/PermissionTrapToken.sol  # TRON permission trap, as code
    ├── permission-trap/reproduce.mjs      # trap demo on any EVM chain (local or testnet)
    ├── detect.mjs                # risk scanner: source mode + address mode
    └── address-scan.mjs          # address mode: on-chain + GoPlus + DexScreener
```

## Run it

```bash
cd crypto-lab
npm install            # dependencies: ethers, solc
npm run wallet         # wallet pipeline demo, no network
npm run detect         # risk-scan the contracts (reads source)
npm run detect:addr -- 0xTOKEN --chain ethereum   # score a live token (no source)
npm run compile        # compile the token, no key, no network
npm run deploy         # deploy the token to Sepolia (needs .env)
npm run local:node     # start a local chain (terminal 1, keep it running)
npm run local:deploy   # deploy to the local chain (terminal 2)
npm run trap           # permission-trap demo (needs the local chain)
npm run honeypot       # honeypot demo (needs the local chain)
```

## 2b. Address mode — score a token with no source code

You often have an address and nothing else. This mode reads three sources and
scores the token:

| Source | What it gives |
|---|---|
| The chain (RPC) | Is it a contract, name, symbol, supply, owner address |
| GoPlus Security API | Honeypot test, taxes, owner powers (mint, blacklist, pause, proxy) |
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
`avalanche`, `local`. Use `--rpc URL` to point at your own node.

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

Exit code: `0` = not high risk, `2` = high risk, `1` = bad input. `--json`
prints the same data as JSON, so you can call it from another script.

Example output (real USDT on Ethereum):

```
  CONTRACT (from the chain)
    name        Tether USD
    symbol      USDT
    supply      80,281,603,379.93
    owner       0xC6CDE…A828

  FINDINGS  —  score 100/100  HIGH RISK
    HIGH   OWNER-SET-BALANCE
    HIGH   BLACKLIST
    MEDIUM MINTABLE
```

That is correct behaviour for USDT, not a bug: Tether really can freeze and
change balances. The score measures **power the owner holds**, not intent. A
score of 0 only means the public data shows no known-bad signal.

If an API is down or rate-limits you, the report lists it under
`COULD NOT CHECK` and still shows the parts that worked.

`npm run detect` scans `token/` and `scam-lab/contracts/`. Expect
`Honeypot.sol` to score HIGH RISK and `MyFunToken.sol` to be flagged **MEDIUM**
for its owner-only `mint` — that's the lesson: a "legit" token can still have
deployer powers, and the scanner can't tell intent, only capability.

## 1. Wallet demo — `wallet/wallet-demo.mjs`

Shows the actual pipeline behind Trust Wallet / TokenPocket:

```
entropy → BIP-39 mnemonic → BIP-32/44 derivation → secp256k1 → address → sign
```

It prints a mnemonic, derives `m/44'/60'/0'/0/{0,1,2}`, restores the same wallet
from the words, signs a message, verifies it, then shows a tampered message being
rejected. **A wallet is a key manager, not a vault** — the coins live on chain.

## 2. Your own token — `token/MyFunToken.sol`

### Deploy to Sepolia with the script

The script compiles the contract, checks the network, deploys it and prints the
address. Testnet only: it refuses any chain that is not Sepolia.

**Step 1 — install:**

```bash
cd crypto-lab
npm install
```

**Step 2 — check the code compiles (no key, no network):**

```bash
node token/deploy.mjs --dry-run
```

**Step 3 — make a throwaway wallet and get free test ETH:**

1. In MetaMask, make a **new account**. Do not use your main wallet.
2. Open <https://sepoliafaucet.com> or the Alchemy Sepolia faucet, paste the new
   address, and ask for test ETH. This ETH is fake and has no value.
3. Get the private key: MetaMask → account menu → **Account details** →
   **Show private key**. Copy it.
4. Get a Sepolia RPC URL: use the free public one
   `https://ethereum-sepolia-rpc.publicnode.com`, or make one at Alchemy.

**Step 4 — put the two values in `crypto-lab/.env`:**

```bash
cp .env.example .env
# then edit .env and fill in SEPOLIA_RPC_URL and PRIVATE_KEY
```

`.env` is already in `.gitignore`. Never commit it.

**Step 5 — deploy:**

```bash
node token/deploy.mjs            # 1,000,000 FUN
node token/deploy.mjs 5000000    # or a custom supply
```

You will see the tx hash, the contract address and an explorer link. Open the
link, then in MetaMask (on Sepolia) choose **Import tokens** and paste the
address. You will hold the full supply.

**Step 6 — send some:** copy the address of a second account of yours, send
100 FUN to it, and watch the balance change in both accounts.

### Local chain — no faucet, no key

A local chain is a test blockchain that runs on your computer. It has fake ETH in
every account. Nothing leaves your machine and it works offline.

**Terminal 1 — start the chain** (leave it running):

```bash
cd crypto-lab
npx hardhat node
```

It prints 20 accounts, each with 10,000 fake ETH, on `http://127.0.0.1:8545`.
The first two are:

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

The scripts print the balances before and after each transfer. The deploy
script saves the contract address in `token/deployments/31337.json`, and
`send.mjs` reads it, so you do not paste an address.

To reset everything, stop the node with `Ctrl+C` and start it again. The chain
starts empty. To keep your work, leave it running.

Use `--token 0xYourContract` if you deployed from Remix instead.

### Or deploy in the browser (no script)

1. Open <https://remix.ethereum.org>, create the file, compile with 0.8.24.
2. *Deploy & Run* → Environment **Injected Provider – MetaMask**, network Sepolia.
3. Deploy with `initialSupply = 1000000`.

Fully local alternative, no faucet: `anvil` (Foundry) or `npx hardhat node`, then
deploy to `http://127.0.0.1:8545` with any of the prefunded dev accounts.

Solana equivalent (devnet, also free):

```bash
solana config set --url devnet
solana-keygen new && solana airdrop 2
spl-token create-token
spl-token create-account <MINT>
spl-token mint <MINT> 1000000
```

## 3. The scams — `scam-lab/`

Five patterns cover essentially every fake-crypto story you'll meet:

| Pattern | Tell |
|---|---|
| **Honeypot** | You can buy, you cannot sell. `transfer` reverts or silently fails. |
| **Impersonation token** | Named "Tether USD"/symbol "USDT" at a contract address that isn't the canonical one. |
| **Unsolicited airdrop** | Tokens you never bought, often with a URL in the name. Interacting = signing an approval. |
| **Permission trap (TRON)** | Real balance, but owner permission belongs to someone else. Tronscan → *Permissions*. |
| **Rug pull** | Real pool, then liquidity removed, or owner mints and dumps. |

`Honeypot.sol` contains working versions of five of these traps *as code you can
read*, so you learn to recognise them in the wild. `detect.mjs` then catches them —
writing the detector is the actual skill, and it's the résumé-worthy part.

On-chain checks the scanner cannot do (use these on real tokens):

- **Etherscan / Solscan** — verified source, mint authority, owner renouncement.
- **Tronscan → Permissions** — who really controls the account.
- **GoPlus Security** / **Token Sniffer** — automated honeypot simulation.
- **RugCheck** (Solana) — mint/freeze authority, LP lock, holder concentration.
- **DexScreener** — liquidity vs. your balance: can you actually exit?

## 4. Permission trap — `scam-lab/permission-trap/`

The scam you saw: a wallet with a real balance that nobody can spend, because
another key holds the **owner permission**. This script rebuilds it so you can
watch it fail and read the revert reason. It runs on the local chain and on any
EVM testnet.

**Why the trap is not TRON-only.** On TRON, an account has permissions, and
`AccountPermissionUpdate` can give the owner permission to another key. EVM
chains have no account permissions. But the same theft exists there: a token
whose owner can move any holder's balance, or an approval you signed. The
sample contract copies the TRON power on EVM, so the lesson works everywhere.

| Chain | Command |
|---|---|
| Local (no key, no faucet) | `node scam-lab/permission-trap/reproduce.mjs` |
| Sepolia | `node scam-lab/permission-trap/reproduce.mjs --chain sepolia` |
| BNB testnet | `... --chain bsc-testnet` |
| Polygon Amoy | `... --chain polygon-amoy` |
| Arbitrum Sepolia | `... --chain arbitrum-sepolia` |
| Base Sepolia | `... --chain base-sepolia` |
| OP Sepolia | `... --chain optimism-sepolia` |

Local run:

```bash
# terminal 1
cd crypto-lab
npx hardhat node

# terminal 2
cd crypto-lab
node scam-lab/permission-trap/reproduce.mjs
```

Testnet run needs a throwaway key with free test gas. Put it in `.env` as
`PRIVATE_KEY`, or pass `--key 0x…`. The script prints the faucet link if the
account is empty. It refuses mainnets by name and by chain id.

```bash
node scam-lab/permission-trap/reproduce.mjs --chain sepolia
node scam-lab/permission-trap/reproduce.mjs --chain bsc-testnet --rpc https://my-node
```

The script does seven steps: deploy, credit the victim, hand the owner
permission to the scammer, attempt a transfer (it reverts), attempt it again as
a real transaction, top up gas (still reverts), then let the scammer drain it.

You will see:

```
TRANSFER FAILED — REVERT REASON
PERMISSION_DENIED: owner permission for this account is held by 0xf39F…2266
- your key cannot sign for it

tx status: 0  (0 = failed)
gas used : 40912
3028.373022 USDT still sits there.
```

That sentence is the whole scam. The balance is real. The permission is not
yours. Adding gas cannot change it.

### 4b. Honeypot — `scam-lab/honeypot/reproduce.mjs`

Run this with the local node: `npm run honeypot`.

It shows the other common trap. The victim buys 500, then cannot sell:
`transfer()` returns `false`, the transaction status is `1`, and the balance
stays at 500. No error appears, so a wallet shows the swap as done. The demo
then shows the sell cap (`max tx`), the owner freeze (`blacklisted`), and minting
1,000,000 new tokens.

Only the local chain is allowed. The script refuses any other network.

### Showing it to a teacher

1. Start the local node, then run the demo. It takes about 10 seconds.
2. Point at the revert reason: the victim's key is not the owner key.
3. Point at step 5: 1 test ETH arrived, and the transfer still failed.
4. Point at step 7: the permission holder moved the full balance.
5. Then run the address scanner on a real token to show the same idea on live
data: `node scam-lab/detect.mjs --address 0xdAC17F958D2ee523a2206206994597C13D831ec7`.

All of it is testnet or local. No real money is involved at any step.

## 5. Questions beginners ask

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

1. First token, in the browser: Remix. See section 2.
2. Repeatable deploy from a script: this lab, or MetaMask + a deploy site.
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

What this lab does instead is honest: a **labelled local simulation**. The token
name says SAMPLE, the chain is your own, and the README says it is fake. That is
fine for a lesson. Sending it to someone as if it were real is fraud.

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

## Rules of the lab

1. Testnet and local chains only. No mainnet deployments.
2. Never deploy `Honeypot.sol` anywhere.
3. Never send a "wallet" or a balance screenshot to someone as if it were real.
   That's not a prank, it's fraud — and the tooling you'd download for it is malware.
4. Your mnemonic is the wallet. Nothing here stores keys; don't commit any.
