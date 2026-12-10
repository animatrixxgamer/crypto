#!/usr/bin/env node
/**
 * reproduce.mjs — the "flash and vanish" illusion, on the local chain.
 *
 *   node scam-lab/vanish/reproduce.mjs
 *   node scam-lab/vanish/reproduce.mjs --to 0xYourPhoneAddress
 *   node scam-lab/vanish/reproduce.mjs --to 0x... --wait 5
 *
 * Needs `npx hardhat node` in another terminal (chain id 31337).
 * Refuses every other chain, because VanishingToken.sol is a sample.
 *
 * What you see:
 *   1. The owner deploys a token.
 *   2. The owner writes 3,000 FUN to the target address. No ETH moves.
 *   3. The target wallet shows 3,000 FUN. It looks like money.
 *   4. After a short wait, the owner sets that balance back to zero.
 *   5. The target wallet shows 0 FUN again. The holder did nothing.
 *
 * The lesson: a token balance is a number in a contract. If the contract owner
 * can write that number, the number is not your money. Check the contract, not
 * the screen.
 *
 * To change the timer by hand, use the local admin panel:
 *   npm run vanish:admin
 */
import { ethers } from "ethers";
import { RPC, OWNER_KEY, compile, fmt, connectLocal } from "./lib.mjs";

const log = (s = "") => console.log(s);
const rule = () => log("─".repeat(72));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

// --- run ------------------------------------------------------------------
log("");
rule();
log("  DEMO — LOCAL CHAIN ONLY (chain id 31337). Fake money.");
log("  A token owner writes a balance, then removes it.");
log("  This is a lesson about token contracts, not a real payment.");
rule();

let target = arg("to");
if (target && !ethers.isAddress(target)) {
  console.error(`\nFAILED — "--to ${target}" is not a wallet address.`);
  process.exit(1);
}

const waitMs = Number(arg("wait", process.env.VANISH_WAIT_MS ?? "10")) * 1000;
if (!Number.isFinite(waitMs) || waitMs < 0) {
  console.error("\nFAILED — --wait must be a number of seconds.");
  process.exit(1);
}

let provider;
try {
  provider = await connectLocal();
} catch (e) {
  console.error(`\nFAILED — ${e.message}. Start one:  npm run local:node`);
  process.exit(1);
}

const owner = new ethers.NonceManager(
  new ethers.Wallet(OWNER_KEY, provider)
);
const ownerAddr = await owner.getAddress();

// With no --to, use a fresh address, so the demo needs no phone and no setup.
target = target ?? ethers.Wallet.createRandom().address;

log(`\n  owner (the "scammer") : ${ownerAddr}`);
log(`  target (the "victim") : ${target}`);
if (!arg("to")) log("    -> a random address; pass --to 0x... to watch a real wallet");

const { abi, bytecode } = compile();
log("\n[1] Owner deploys the token …");
const token = await new ethers.ContractFactory(abi, bytecode, owner).deploy();
await token.waitForDeployment();
const address = await token.getAddress();
log(`    contract : ${address}`);
log(`    symbol   : ${await token.symbol()}`);
log("    -> import this address in MetaMask to see the balance on screen.");

const amount = ethers.parseUnits("3000", 18);
log(`\n[2] Owner writes 3,000 FUN to the target. No ETH moves …`);
await (await token.flash(target, amount)).wait();
log(`    balance on chain : ${fmt(await token.balanceOf(target))} FUN`);
log("    -> the wallet shows 3,000 FUN. It looks like money. It is not.");

log(`\n[3] Waiting ${waitMs / 1000}s. Look at the wallet now.`);
await sleep(waitMs);

log("\n[4] Owner sets that balance back to zero. The holder does nothing …");
await (await token.unflash(target)).wait();
log(`    balance on chain : ${fmt(await token.balanceOf(target))} FUN`);
log("    -> the 3,000 FUN is gone. The holder signed nothing.");

rule();
log("  WHAT THIS SHOWS");
rule();
log("  1. A wallet balance is a number in a contract, not coins in a wallet.");
log("  2. If the owner can write that number, the balance is not yours.");
log("  3. No real money moved here. The token has no market and no value.");
log("  4. On a real chain, the same power is called owner-set-balance or");
log("     burn-from-anyone. detect.mjs gives it two HIGH findings, 60/100.");
log("  5. Before you trust a balance: check the token address, then the owner");
log("     powers, then try to sell a small amount.");
log("");
