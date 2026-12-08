#!/usr/bin/env node
/**
 * deploy.mjs — compile MyFunToken.sol and deploy it to a test chain.
 *
 *   node token/deploy.mjs --dry-run             # compile only, no network
 *   node token/deploy.mjs --local               # local chain, no faucet needed
 *   node token/deploy.mjs --local 5000000       # local, custom supply
 *   node token/deploy.mjs                       # Sepolia (needs .env)
 *
 * Local mode talks to `npx hardhat node` on http://127.0.0.1:8545 (chain id
 * 31337). It uses the well-known Hardhat account #0, which holds 10,000 fake
 * ETH. No faucet, no key, no real money.
 *
 * Sepolia mode needs, in crypto-lab/.env or the environment:
 *   SEPOLIA_RPC_URL   e.g. https://ethereum-sepolia-rpc.publicnode.com
 *   PRIVATE_KEY       a NEW throwaway wallet that holds test ETH only
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ethers } from "ethers";
import { compileMyFunToken } from "./compile.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SEPOLIA_CHAIN_ID = 11155111n;
const LOCAL_CHAIN_ID = 31337n;
const LOCAL_RPC = "http://127.0.0.1:8545";

// Hardhat account #0. Public, printed by `npx hardhat node`. Fake ETH only.
const LOCAL_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const LOCAL_ACCOUNT_1 = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

const log = (s = "") => console.log(s);
const rule = () => log("─".repeat(64));

// --- tiny .env reader, so we need no extra dependency ---------------------
function loadEnv() {
  const file = join(ROOT, ".env");
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
}

function saveDeployment(chainId, data) {
  const dir = join(HERE, "deployments");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${chainId}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return file;
}

// --- args -----------------------------------------------------------------
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const local = args.includes("--local");
const supplyArg = args.find((a) => /^\d+$/.test(a));
const initialSupply = BigInt(supplyArg ?? 1_000_000n);

const expectedChain = local ? LOCAL_CHAIN_ID : SEPOLIA_CHAIN_ID;
const networkName = local ? "local Hardhat chain" : "Sepolia";

// --- run ------------------------------------------------------------------
log("");
rule();
log(`  MyFunToken deploy — TESTNET ONLY — ${networkName}`);
log(`  Real value: none. Chain id: ${expectedChain}${local ? " (fake ETH from the node)" : ""}.`);
rule();

log("\n[1] Compiling token/MyFunToken.sol …");
const { abi, bytecode } = compileMyFunToken();
const sizeKb = (bytecode.length - 2) / 2 / 1024;
log(`    ok — ${abi.length} ABI entries, ${sizeKb.toFixed(1)} KB bytecode`);
log(`    constructor supply: ${initialSupply} whole tokens`);

if (dryRun) {
  log("\n[2] --dry-run: stopping before any network call.");
  log("    Local:   npx hardhat node            (in another terminal)");
  log("             node token/deploy.mjs --local");
  log("    Sepolia: set SEPOLIA_RPC_URL and PRIVATE_KEY, then run without flags.");
  rule();
  log("");
  process.exit(0);
}

loadEnv();

const rpc = local
  ? (process.env.LOCAL_RPC_URL ?? LOCAL_RPC)
  : process.env.SEPOLIA_RPC_URL;
const pk = local ? (process.env.PRIVATE_KEY ?? LOCAL_KEY) : process.env.PRIVATE_KEY;

if (!rpc || !pk) {
  console.error("\n[2] FAILED — missing configuration.");
  console.error("    For Sepolia: set SEPOLIA_RPC_URL and PRIVATE_KEY in crypto-lab/.env");
  console.error("    For local:   start `npx hardhat node`, then add --local");
  console.error("    Never commit .env.");
  process.exit(1);
}

log("\n[2] Connecting …");
const provider = new ethers.JsonRpcProvider(rpc);

let network;
try {
  network = await provider.getNetwork();
} catch {
  console.error(`\n    FAILED — cannot reach ${rpc}.`);
  console.error(local
    ? "    Start the local node first:  npx hardhat node"
    : "    Check SEPOLIA_RPC_URL in .env.");
  process.exit(1);
}

if (network.chainId !== expectedChain) {
  console.error(`\n    FAILED — wrong network: chain id ${network.chainId}.`);
  console.error(`    Expected ${expectedChain} (${networkName}). Refusing to deploy.`);
  process.exit(1);
}

const wallet = new ethers.Wallet(pk, provider);
const balance = await provider.getBalance(wallet.address);
log(`    chain   : ${network.name === "unknown" ? networkName : network.name} (${network.chainId})`);
log(`    account : ${wallet.address}`);
log(`    balance : ${ethers.formatEther(balance)} ETH`);

if (balance === 0n) {
  console.error("\n    FAILED — no ETH for gas.");
  console.error(local
    ? "    The local node is fresh; restart it and use account #0."
    : "    Get test ETH at https://sepoliafaucet.com");
  process.exit(1);
}

log("\n[3] Deploying …");
const factory = new ethers.ContractFactory(abi, bytecode, wallet);
const contract = await factory.deploy(initialSupply);
const deployTx = contract.deploymentTransaction();
const explorerTx = local
  ? "(local chain — no explorer)"
  : `https://sepolia.etherscan.io/tx/${deployTx.hash}`;
log(`    tx hash : ${deployTx.hash}`);
log(`    explorer: ${explorerTx}`);

log("\n[4] Waiting for confirmation …");
await contract.waitForDeployment();
const address = await contract.getAddress();
const receipt = await provider.getTransactionReceipt(deployTx.hash);

const [name, symbol, decimals, totalSupply] = await Promise.all([
  contract.name(),
  contract.symbol(),
  contract.decimals(),
  contract.totalSupply(),
]);

const file = saveDeployment(network.chainId, {
  address,
  name,
  symbol,
  decimals: Number(decimals),
  supply: totalSupply.toString(),
  chainId: Number(network.chainId),
  txHash: deployTx.hash,
  blockNumber: receipt?.blockNumber ?? null,
  deployer: wallet.address,
});

rule();
log("  DEPLOYED");
rule();
log(`  contract : ${address}`);
log(`  name     : ${name} (${symbol}), ${decimals} decimals`);
log(`  supply   : ${ethers.formatUnits(totalSupply, decimals)} ${symbol}`);
log(`  holder   : ${wallet.address} (deployer)`);
log(`  explorer : ${local ? "(local chain — no explorer)" : `https://sepolia.etherscan.io/address/${address}`}`);
log(`  saved    : ${file.replace(ROOT + "/", "")}`);
log("");

if (local) {
  log("  Send some tokens now (second terminal, node still running):");
  log(`    node token/send.mjs --local ${LOCAL_ACCOUNT_1} 1000`);
  log("");
  log("  Account #0 (deployer) : 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
  log(`  Account #1 (receiver) : ${LOCAL_ACCOUNT_1}`);
} else {
  log("  Next: MetaMask → Sepolia → Import tokens → paste the address.");
  log("  This token has no market, no price and no value. Testnet only.");
}
log("");
