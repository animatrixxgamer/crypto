#!/usr/bin/env node
/**
 * reproduce.mjs — the TRON permission trap, on a local chain.
 *
 *   node scam-lab/permission-trap/reproduce.mjs
 *
 * Needs `npx hardhat node` running in another terminal (chain id 31337).
 *
 * Story:
 *   1. The scammer deploys a token and credits the victim's address.
 *   2. The scammer keeps the owner permission of that address.
 *   3. The victim sees a real balance and tries to transfer. It reverts.
 *   4. The victim gets gas. It still reverts: gas was never the problem.
 *   5. The permission holder moves the whole balance out.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import solc from "solc";
import { ethers } from "ethers";

const HERE = dirname(fileURLToPath(import.meta.url));
const RPC = process.env.LOCAL_RPC_URL ?? "http://127.0.0.1:8545";

// Public Hardhat test key #0. Fake ETH only.
const SCAMMER_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const log = (s = "") => console.log(s);
const rule = () => log("─".repeat(72));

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

// --- run -----------------------------------------------------------------
log("");
rule();
log("  TRON PERMISSION TRAP — LOCAL CHAIN REPRODUCTION");
log("  Fake token, fake ETH, local chain. No real value.");
rule();

const provider = new ethers.JsonRpcProvider(RPC);
try {
  await provider.getNetwork();
} catch {
  console.error(`\nFAILED — no local chain at ${RPC}.`);
  console.error("Start one first:  npx hardhat node");
  process.exit(1);
}

// NonceManager keeps the nonce correct across many quick transactions.
const scammerBase = new ethers.Wallet(SCAMMER_KEY, provider);
const scammer = new ethers.NonceManager(scammerBase);
const scammerAddr = scammerBase.address;

// A fresh wallet with 0 ETH, like a victim who only got the "login".
const victimBase = ethers.Wallet.createRandom().connect(provider);
const victim = new ethers.NonceManager(victimBase);
const victimAddr = victimBase.address;

log(`\n  scammer : ${scammerAddr}`);
log(`  victim  : ${victimAddr}`);
log("  (the victim holds a seed phrase, and nothing else)");

const { abi, bytecode } = compile();
log("\n[1] Scammer deploys the token …");
const token = await new ethers.ContractFactory(abi, bytecode, scammer).deploy();
await token.waitForDeployment();
const address = await token.getAddress();
log(`    contract: ${address}`);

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
const ethBalance = async (addr) => {
  const wei = await provider.send("eth_getBalance", [addr, "latest"]);
  return ethers.formatEther(BigInt(wei));
};

log("[5] Scammer sends 1 fake ETH \"for the gas fee\" …");
log(`    victim ETH before: ${await ethBalance(victimAddr)}`);
await (await scammer.sendTransaction({ to: victimAddr, value: ethers.parseEther("1") })).wait();
log(`    victim ETH after : ${await ethBalance(victimAddr)}`);

log("\n[6] Victim tries again, now as a real transaction …");
// Sign and broadcast by hand so we can read the receipt even when it fails.
const data = token.interface.encodeFunctionData("transfer", [
  scammerAddr,
  ethers.parseUnits("100", 18),
]);
const net = await provider.getNetwork();
const fee = await provider.getFeeData();
const signed = await victimBase.signTransaction({
  to: address,
  data,
  nonce: await provider.getTransactionCount(victimAddr, "pending"),
  gasLimit: 200_000n,
  maxFeePerGas: fee.maxFeePerGas,
  maxPriorityFeePerGas: fee.maxPriorityFeePerGas,
  chainId: net.chainId,
  type: 2,
});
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
  for (let i = 0; i < 20 && !receipt; i++) {
    receipt = await provider.getTransactionReceipt(hash);
    if (!receipt) await new Promise((r) => setTimeout(r, 250));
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
log("  2. Gas (TRX/ETH) was never the problem — the owner key was.");
log("  3. On TRON, check Tronscan -> Permissions before you trust a wallet.");
log("  4. Never add funds to a wallet whose seed phrase someone gave you.");
log("");
