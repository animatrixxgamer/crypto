#!/usr/bin/env node
/**
 * reproduce.mjs — the permission trap, on any EVM chain.
 *
 *   node scam-lab/permission-trap/reproduce.mjs                  # local chain
 *   node scam-lab/permission-trap/reproduce.mjs --chain sepolia  # testnet
 *   node scam-lab/permission-trap/reproduce.mjs --chain bsc-testnet --rpc URL
 *
 * Local mode needs `npx hardhat node` (chain id 31337) in another terminal.
 * Testnet mode needs a throwaway key with free test ETH in PRIVATE_KEY,
 * or passed with --key. Mainnets are refused.
 *
 * Story (same on every chain):
 *   1. The scammer deploys a token and credits the victim's address.
 *   2. The scammer keeps the owner permission of that address.
 *   3. The victim sees a real balance and tries to transfer. It reverts.
 *   4. The victim gets gas. It still reverts: gas was never the problem.
 *   5. The permission holder moves the whole balance out.
 *
 * On TRON this is AccountPermissionUpdate. On EVM chains there is no account
 * permission, so this contract models the same power: a balance you can see
 * but a key you do not hold cannot move it.
 */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import solc from "solc";
import { ethers } from "ethers";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");

// Public Hardhat test key #0. Fake ETH only.
const LOCAL_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const CHAINS = {
  local: { id: 31337n, name: "local Hardhat chain", rpc: "http://127.0.0.1:8545", faucet: null },
  sepolia: { id: 11155111n, name: "Sepolia", rpc: "https://ethereum-sepolia-rpc.publicnode.com", faucet: "https://sepoliafaucet.com" },
  "bsc-testnet": { id: 97n, name: "BNB testnet", rpc: "https://bsc-testnet-rpc.publicnode.com", faucet: "https://www.bnbchain.org/en/testnet-faucet" },
  "polygon-amoy": { id: 80002n, name: "Polygon Amoy", rpc: "https://polygon-amoy-bor-rpc.publicnode.com", faucet: "https://faucet.polygon.technology" },
  "arbitrum-sepolia": { id: 421614n, name: "Arbitrum Sepolia", rpc: "https://arbitrum-sepolia-rpc.publicnode.com", faucet: "https://faucet.arbitrum.io" },
  "base-sepolia": { id: 84532n, name: "Base Sepolia", rpc: "https://base-sepolia-rpc.publicnode.com", faucet: "https://portal.cdp.coinbase.com/products/faucet" },
  "optimism-sepolia": { id: 11155420n, name: "OP Sepolia", rpc: "https://optimism-sepolia-rpc.publicnode.com", faucet: "https://app.optimism.io/faucet" },
};

// Real money chains. The script refuses these, by name and by chain id.
const MAINNETS = new Map([
  [1n, "Ethereum"],
  [56n, "BNB Chain"],
  [137n, "Polygon"],
  [42161n, "Arbitrum One"],
  [8453n, "Base"],
  [10n, "OP Mainnet"],
  [43114n, "Avalanche"],
]);
const MAINNET_NAMES = new Map([
  ["ethereum", "Ethereum"],
  ["mainnet", "Ethereum"],
  ["bsc", "BNB Chain"],
  ["polygon", "Polygon"],
  ["arbitrum", "Arbitrum One"],
  ["base", "Base"],
  ["optimism", "OP Mainnet"],
  ["avalanche", "Avalanche"],
]);

const log = (s = "") => console.log(s);
const rule = () => log("─".repeat(72));

function arg(name, short) {
  const a = process.argv.slice(2);
  const i = a.findIndex((x) => x === name || (short && x === short));
  if (i === -1) return undefined;
  const v = a[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
}

function loadEnv() {
  const file = join(ROOT, ".env");
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}

function compile() {
  const source = readFileSync(
    join(HERE, "..", "contracts", "PermissionTrapToken.sol"),
    "utf8"
  );
  const input = {
    language: "Solidity",
    sources: { "PermissionTrapToken.sol": { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  for (const e of out.errors ?? []) {
    if (e.severity === "error") {
      console.error(e.formattedMessage);
      throw new Error("compile failed");
    }
  }
  const c = out.contracts["PermissionTrapToken.sol"]["PermissionTrapToken"];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
}

function explainRevert(err) {
  const out = { reason: null, raw: null };
  if (err.data) {
    out.raw = err.data;
    try {
      const parsed = new ethers.Interface(["error Error(string)"]).parseError(err.data);
      if (parsed) out.reason = parsed.args[0];
    } catch {
      /* not Error(string) */
    }
  }
  if (!out.reason) out.reason = err.reason ?? err.shortMessage ?? err.message;
  return out;
}

// --- setup -----------------------------------------------------------------
const chainKey = (arg("--chain", "-c") ?? "local").toLowerCase();
if (MAINNET_NAMES.has(chainKey)) {
  console.error(`REFUSED — "${chainKey}" is ${MAINNET_NAMES.get(chainKey)}, a real money chain.`);
  console.error("This demo runs on testnets and local chains only.");
  console.error(`Testnets: ${Object.keys(CHAINS).join(", ")}`);
  process.exit(1);
}
const cfg = CHAINS[chainKey];
if (!cfg) {
  console.error(`Unknown chain "${chainKey}".`);
  console.error(`Pick one: ${Object.keys(CHAINS).join(", ")}`);
  process.exit(1);
}

loadEnv();
const rpc = arg("--rpc") ?? process.env[`${chainKey.toUpperCase().replace(/-/g, "_")}_RPC_URL`] ?? cfg.rpc;
const pk = arg("--key") ?? (chainKey === "local" ? (process.env.PRIVATE_KEY ?? LOCAL_KEY) : process.env.PRIVATE_KEY);
const isLocal = chainKey === "local";

log("");
rule();
log("  PERMISSION TRAP — REPRODUCTION");
log(`  Chain: ${cfg.name} (${cfg.id}) — ${isLocal ? "local chain, fake ETH" : "TESTNET"}`);
log("  Fake token. No real value. Educational only.");
rule();

const provider = new ethers.JsonRpcProvider(rpc);
let net;
try {
  net = await provider.getNetwork();
} catch {
  console.error(`\nFAILED — cannot reach ${rpc}.`);
  console.error(isLocal
    ? "Start a local chain first:  npx hardhat node"
    : "Check the RPC URL or the network name.");
  process.exit(1);
}

if (MAINNETS.has(net.chainId)) {
  console.error(`\nREFUSED — chain id ${net.chainId} is ${MAINNETS.get(net.chainId)} (real money).`);
  console.error("This demo is for testnets and local chains only.");
  process.exit(1);
}
if (net.chainId !== cfg.id) {
  console.error(`\nFAILED — wrong network: chain id ${net.chainId}, expected ${cfg.id} (${cfg.name}).`);
  process.exit(1);
}

if (!pk) {
  console.error(`\nFAILED — no key for ${cfg.name}.`);
  console.error("Put a throwaway TESTNET key in crypto-lab/.env as PRIVATE_KEY,");
  console.error("or pass --key 0x…. Never use a key that holds real money.");
  if (cfg.faucet) console.error(`Get free test ETH: ${cfg.faucet}`);
  process.exit(1);
}

const scammerBase = new ethers.Wallet(pk, provider);
const balance = await provider.getBalance(scammerBase.address);
if (balance === 0n) {
  console.error(`\nFAILED — ${scammerBase.address} has no ${isLocal ? "ETH" : "test gas"}.`);
  if (cfg.faucet) console.error(`Get free test funds: ${cfg.faucet}`);
  process.exit(1);
}

// NonceManager keeps the nonce correct across many quick transactions.
const scammer = new ethers.NonceManager(scammerBase);
const scammerAddr = scammerBase.address;

// A fresh wallet with 0 ETH, like a victim who only got the "login".
const victimBase = ethers.Wallet.createRandom().connect(provider);
const victim = new ethers.NonceManager(victimBase);
const victimAddr = victimBase.address;

log(`\n  scammer : ${scammerAddr}`);
log(`  balance : ${ethers.formatEther(balance)} ${isLocal ? "ETH" : "test ETH"}`);
log(`  victim  : ${victimAddr}`);
log("  (the victim holds a seed phrase, and nothing else)");

const { abi, bytecode } = compile();
log("\n[1] Scammer deploys the token …");
const token = await new ethers.ContractFactory(abi, bytecode, scammer).deploy();
await token.waitForDeployment();
const address = await token.getAddress();
log(`    contract: ${address}`);
if (!isLocal) log("    open the explorer and paste this address: it looks like a real USDT");

log("\n[2] Scammer credits the victim's address with 3,028.373022 USDT …");
const amount = ethers.parseUnits("3028.373022", 18);
await (await token.credit(victimAddr, amount)).wait();
log(`    victim balance: ${ethers.formatUnits(await token.balanceOf(victimAddr), 18)} USDT`);

log("\n[3] Scammer keeps the owner permission (TRON: AccountPermissionUpdate) …");
await (await token.setOwnerPermission(victimAddr, scammerAddr)).wait();
log(`    owner permission of victim: ${await token.ownerPermission(victimAddr)}`);
log(`    victim's own key           : ${victimAddr}`);
log("    -> different keys, so the victim cannot sign a transfer.");

const victimToken = token.connect(victim);

log("\n[4] Victim tries to send 100 USDT …");
try {
  await victimToken.transfer.staticCall(scammerAddr, ethers.parseUnits("100", 18));
  log("    UNEXPECTED: the call succeeded.");
} catch (err) {
  const { reason, raw } = explainRevert(err);
  rule();
  log("  TRANSFER FAILED — REVERT REASON");
  rule();
  log(`  ${reason}`);
  if (raw) log(`\n  raw revert data: ${raw.slice(0, 74)}…`);
  rule();
  log("");
}

// Read ETH straight from the node: the provider caches getBalance briefly.
const nativeBalance = async (addr) => {
  const wei = await provider.send("eth_getBalance", [addr, "latest"]);
  return ethers.formatEther(BigInt(wei));
};

log("[5] Scammer sends 1 test ETH \"for the gas fee\" …");
log(`    victim before: ${await nativeBalance(victimAddr)}`);
await (await scammer.sendTransaction({ to: victimAddr, value: ethers.parseEther("1") })).wait();
log(`    victim after : ${await nativeBalance(victimAddr)}`);

log("\n[6] Victim tries again, now as a real transaction …");
// Sign and broadcast by hand so we can read the receipt even when it fails.
const data = token.interface.encodeFunctionData("transfer", [
  scammerAddr,
  ethers.parseUnits("100", 18),
]);
const fee = await provider.getFeeData();
const baseTx = {
  to: address,
  data,
  nonce: await provider.getTransactionCount(victimAddr, "pending"),
  gasLimit: 200_000n,
  chainId: net.chainId,
};
let signed;
if (fee.maxFeePerGas != null) {
  signed = await victimBase.signTransaction({
    ...baseTx,
    maxFeePerGas: fee.maxFeePerGas,
    maxPriorityFeePerGas: fee.maxPriorityFeePerGas ?? 0n,
    type: 2,
  });
} else {
  signed = await victimBase.signTransaction({ ...baseTx, gasPrice: fee.gasPrice, type: 0 });
}
// Hardhat answers a reverting tx with an error, but still mines it. Catch that,
// keep the tx hash, then read the receipt to show that gas was spent.
let hash = null;
let sendError = null;
try {
  hash = await provider.send("eth_sendRawTransaction", [signed]);
} catch (err) {
  sendError = err;
  hash = err.info?.error?.data?.txHash ?? err.error?.data?.txHash ?? null;
}

let receipt = null;
if (hash) {
  for (let i = 0; i < 40 && !receipt; i++) {
    receipt = await provider.getTransactionReceipt(hash);
    if (!receipt) await new Promise((r) => setTimeout(r, 500));
  }
}
log(`    tx hash  : ${hash ?? "(rejected before mining)"}`);
log(`    tx status: ${receipt ? receipt.status : "rejected"}  (0 = failed)`);
log(`    gas used : ${receipt ? receipt.gasUsed.toString() : "n/a"}`);
if (!receipt && sendError) log(`    node said: ${sendError.shortMessage}`);
try {
  await provider.call({ to: address, from: victimAddr, data });
  log("    UNEXPECTED: the call succeeded.");
} catch (err) {
  log(`    reason   : ${explainRevert(err).reason}`);
}
log("    Balance is unchanged:");
log(`      ${ethers.formatUnits(await token.balanceOf(victimAddr), 18)} USDT still sits there.`);

log("\n[7] The permission holder moves the balance out …");
await (await token.connect(scammer).spendFrom(victimAddr, scammerAddr, amount)).wait();
log(`    victim  : ${ethers.formatUnits(await token.balanceOf(victimAddr), 18)} USDT`);
log(`    scammer : ${ethers.formatUnits(await token.balanceOf(scammerAddr), 18)} USDT`);

rule();
log("  WHAT THIS SHOWS");
rule();
log("  1. A visible balance does not mean you control it.");
log("  2. Gas (TRX/ETH/BNB) was never the problem — the owner key was.");
log("  3. TRON: check Tronscan -> Permissions.");
log("     EVM  : check the token owner and any approval you signed.");
log("  4. Never add funds to a wallet whose seed phrase someone gave you.");
log("");
log(`  Same contract on every EVM chain. Ran on: chain id ${net.chainId}.`);
log("");
