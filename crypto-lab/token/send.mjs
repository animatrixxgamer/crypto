#!/usr/bin/env node
/**
 * send.mjs — send MyFunToken from the deployer account to any address.
 *
 *   node token/send.mjs --local 0x7099…79C8 1000     # local chain
 *   node token/send.mjs 0x7099…79C8 1000             # Sepolia (.env key)
 *   node token/send.mjs --local 0x7099…79C8 1000 --token 0xYourContract
 *
 * It reads the contract address from token/deployments/<chainId>.json, which
 * deploy.mjs writes. Use --token to point at a different contract.
 */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ethers } from "ethers";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const LOCAL_RPC = "http://127.0.0.1:8545";
const LOCAL_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const log = (s = "") => console.log(s);
const rule = () => log("─".repeat(64));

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

const ABI = [
  "function transfer(address to, uint256 value) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

// --- args -----------------------------------------------------------------
const args = process.argv.slice(2);
const local = args.includes("--local");
const tokenFlag = args.indexOf("--token");
const tokenOverride = tokenFlag !== -1 ? args[tokenFlag + 1] : null;

const positional = args.filter(
  (a, i) => !a.startsWith("--") && args[i - 1] !== "--token"
);
const [toArg, amountArg] = positional;

if (!toArg || !amountArg || !ethers.isAddress(toArg)) {
  console.error("\nUsage:");
  console.error("  node token/send.mjs --local <address> <amount>");
  console.error("  node token/send.mjs <address> <amount>            # Sepolia");
  console.error("\nExample:");
  console.error("  node token/send.mjs --local 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 1000");
  process.exit(1);
}

loadEnv();

const rpc = local
  ? (process.env.LOCAL_RPC_URL ?? LOCAL_RPC)
  : process.env.SEPOLIA_RPC_URL;
const pk = local ? (process.env.PRIVATE_KEY ?? LOCAL_KEY) : process.env.PRIVATE_KEY;

if (!rpc || !pk) {
  console.error("\nFAILED — missing configuration.");
  console.error("  Local:   start `npx hardhat node` and use --local");
  console.error("  Sepolia: set SEPOLIA_RPC_URL and PRIVATE_KEY in crypto-lab/.env");
  process.exit(1);
}

const provider = new ethers.JsonRpcProvider(rpc);
const network = await provider.getNetwork();
const wallet = new ethers.Wallet(pk, provider);

// --- find the contract ----------------------------------------------------
let address = tokenOverride;
if (!address) {
  const file = join(HERE, "deployments", `${network.chainId}.json`);
  if (!existsSync(file)) {
    console.error(`\nFAILED — no deployment saved for chain id ${network.chainId}.`);
    console.error("  Deploy first:  node token/deploy.mjs" + (local ? " --local" : ""));
    process.exit(1);
  }
  address = JSON.parse(readFileSync(file, "utf8")).address;
}

const token = new ethers.Contract(address, ABI, wallet);
const symbol = await token.symbol();
const decimals = await token.decimals();
const amount = ethers.parseUnits(amountArg, decimals);
const receiver = ethers.getAddress(toArg);

log("");
rule();
log(`  MyFunToken transfer — ${local ? "LOCAL CHAIN (fake ETH)" : "SEPOLIA (testnet)"}`);
rule();
log(`  contract : ${address}`);
log(`  from     : ${wallet.address}`);
log(`  to       : ${receiver}`);
log(`  amount   : ${amountArg} ${symbol}`);

const fromBefore = await token.balanceOf(wallet.address);
const toBefore = await token.balanceOf(receiver);

if (fromBefore < amount) {
  console.error(`\nFAILED — sender has only ${ethers.formatUnits(fromBefore, decimals)} ${symbol}.`);
  process.exit(1);
}

log(`\n  balances before:`);
log(`    sender   : ${ethers.formatUnits(fromBefore, decimals)} ${symbol}`);
log(`    receiver : ${ethers.formatUnits(toBefore, decimals)} ${symbol}`);

log("\n  Sending …");
const tx = await token.transfer(receiver, amount);
log(`  tx hash  : ${tx.hash}`);
await tx.wait(1);

const fromAfter = await token.balanceOf(wallet.address);
const toAfter = await token.balanceOf(receiver);

rule();
log("  DONE");
rule();
log(`  balances after:`);
log(`    sender   : ${ethers.formatUnits(fromAfter, decimals)} ${symbol}`);
log(`    receiver : ${ethers.formatUnits(toAfter, decimals)} ${symbol}`);
log(`  change   : ${ethers.formatUnits(toAfter - toBefore, decimals)} ${symbol} moved in 1 block`);
log("");
