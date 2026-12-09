#!/usr/bin/env node
/**
 * reproduce.mjs — the honeypot, on the local chain.
 *
 *   node scam-lab/honeypot/reproduce.mjs
 *
 * Needs `npx hardhat node` in another terminal (chain id 31337).
 * Refuses every other chain, because Honeypot.sol is a sample and must not go
 * on a public network.
 *
 * What you see:
 *   1. The victim can buy: the owner sends tokens to the victim's address.
 *   2. The victim gets gas, then cannot sell: transfer() returns false, the
 *      tx "succeeds", and the balance does not move. No error, no revert.
 *   3. The owner freezes the victim: transfer() now reverts.
 *   4. The owner mints new supply and can dump it on buyers.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import solc from "solc";
import { ethers } from "ethers";

const HERE = dirname(fileURLToPath(import.meta.url));
const RPC = process.env.LOCAL_RPC_URL ?? "http://127.0.0.1:8545";
const LOCAL_CHAIN = 31337n;

// Public Hardhat account #0. Fake ETH only.
const OWNER_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const log = (s = "") => console.log(s);
const rule = () => log("─".repeat(72));

function compile() {
  const source = readFileSync(join(HERE, "..", "contracts", "Honeypot.sol"), "utf8");
  const input = {
    language: "Solidity",
    sources: { "Honeypot.sol": { content: source } },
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
  const c = out.contracts["Honeypot.sol"]["Honeypot"];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
}

function explain(err) {
  if (err?.reason) return err.reason;
  const msg = err?.shortMessage ?? err?.message ?? String(err);
  return msg;
}

const fmt = (v) => ethers.formatUnits(v, 18);

// --- run ------------------------------------------------------------------
log("");
rule();
log("  HONEYPOT — LOCAL CHAIN REPRODUCTION");
log("  You can buy. You cannot sell. No real value.");
rule();

const provider = new ethers.JsonRpcProvider(RPC);
let net;
try {
  net = await provider.getNetwork();
} catch {
  console.error(`\nFAILED — no chain at ${RPC}. Start one:  npx hardhat node`);
  process.exit(1);
}
if (net.chainId !== LOCAL_CHAIN) {
  console.error(`\nREFUSED — chain id ${net.chainId}. This sample runs on the local chain only (31337).`);
  process.exit(1);
}

const ownerBase = new ethers.Wallet(OWNER_KEY, provider);
const owner = new ethers.NonceManager(ownerBase);
const ownerAddr = ownerBase.address;

const buyerBase = ethers.Wallet.createRandom().connect(provider);
const buyer = new ethers.NonceManager(buyerBase);
const buyerAddr = buyerBase.address;

log(`\n  owner (deployer) : ${ownerAddr}`);
log(`  victim           : ${buyerAddr}`);

const { abi, bytecode } = compile();
log("\n[1] Owner deploys the token: name \"Totally Real USD\", symbol \"USDT\" …");
const token = await new ethers.ContractFactory(abi, bytecode, owner).deploy();
await token.waitForDeployment();
const address = await token.getAddress();
log(`    contract : ${address}`);
log(`    supply   : ${fmt(await token.totalSupply())} ${await token.symbol()}`);
log("    -> the name copies USDT. The address does not match the real one.");

log("\n[2] Owner turns trading on …");
await (await token.setTrading(true)).wait();
log(`    tradingEnabled: ${await token.tradingEnabled()}`);

log("\n[3] Victim buys 500 …");
await (await token.transfer(buyerAddr, ethers.parseUnits("500", 18))).wait();
const bought = await token.balanceOf(buyerAddr);
log(`    victim balance: ${fmt(bought)}`);

// Read ETH straight from the node: the provider caches getBalance briefly.
const ethBalance = async (addr) => {
  const wei = await provider.send("eth_getBalance", [addr, "latest"]);
  return ethers.formatEther(BigInt(wei));
};

log("\n[4] Owner sends 1 fake ETH \"for gas\" …");
log(`    victim ETH before: ${await ethBalance(buyerAddr)}`);
await (await owner.sendTransaction({ to: buyerAddr, value: ethers.parseEther("1") })).wait();
log(`    victim ETH after : ${await ethBalance(buyerAddr)}`);
log("    -> gas is not the problem. The next step shows why.");

log("\n[5] Victim sells 100 back …");
const sellAmount = ethers.parseUnits("100", 18);
const tokenAsBuyer = token.connect(buyer);

const preview = await tokenAsBuyer.transfer.staticCall(ownerAddr, sellAmount);
log(`    transfer() returned: ${preview}   <- false means "no"`);
log("    the wallet sees no error, so it shows the swap as done");

const tx = await tokenAsBuyer.transfer(ownerAddr, sellAmount);
const receipt = await tx.wait();
log(`    tx status: ${receipt.status}  (1 = the chain says success)`);
log("    gas was paid, nothing moved:");
log(`      before: ${fmt(bought)}`);
log(`      after : ${fmt(await token.balanceOf(buyerAddr))}`);

log("\n[6] Victim tries to sell 1,500 at once (the cap is 1,000) …");
try {
  await tokenAsBuyer.transfer.staticCall(ownerAddr, ethers.parseUnits("1500", 18));
  log("    UNEXPECTED: the call succeeded.");
} catch (err) {
  rule();
  log("  SELL FAILED — REVERT REASON");
  rule();
  log(`  ${explain(err)}`);
  rule();
  log("");
}

log("[7] Owner freezes the victim …");
await (await token.blacklist(buyerAddr)).wait();
log(`    isBlacklisted(victim): ${await token.isBlacklisted(buyerAddr)}`);
try {
  await tokenAsBuyer.transfer.staticCall(ownerAddr, ethers.parseUnits("1", 18));
  log("    UNEXPECTED: the call succeeded.");
} catch (err) {
  log(`    any transfer now fails: ${explain(err)}`);
}

log("\n[8] Owner mints 1,000,000 more and can dump it …");
const before = await token.totalSupply();
await (await token.mint(ownerAddr, ethers.parseUnits("1000000", 18))).wait();
log(`    supply before: ${fmt(before)}`);
log(`    supply after : ${fmt(await token.totalSupply())}`);
log(`    owner balance: ${fmt(await token.balanceOf(ownerAddr))} (can sell into any buyer)`);

rule();
log("  WHAT THIS SHOWS");
rule();
log("  1. A 'success' status does not mean tokens moved. Check balances.");
log("  2. transfer() returning false is a silent trap; many wallets hide it.");
log("  3. The owner can freeze you and mint more supply at will.");
log("  4. detect.mjs flags this sample: run `npm run detect`.");
log("     A live token: run `node scam-lab/detect.mjs --address 0x…`.");
log("");
