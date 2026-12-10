#!/usr/bin/env node
/**
 * demo.mjs — one command for the teacher.
 *
 *   npm run demo
 *
 * Starts `npx hardhat node`, waits for it, runs the permission-trap demo and
 * the honeypot demo, then stops the node. It tries to stop the node after a
 * failed demo and after Ctrl+C. If a local node is already running, it uses
 * that node and leaves it alone.
 */
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8545;
const RPC = `http://127.0.0.1:${PORT}`;
const LOCAL_CHAIN_ID = 31337;

let nodeOutput = "";
let node = null;
let startedHere = false;
let usedExisting = false;
let stopping = false;
let signalReceived = null;

const log = (s = "") => console.log(s);
const rule = () => log("=".repeat(72));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function chainId() {
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body.result ? Number(BigInt(body.result)) : null;
  } catch {
    return null;
  }
}

function nodeTail() {
  const text = nodeOutput.trim();
  return text ? text.split("\n").slice(-20).join("\n") : "(no node output)";
}

function signalNode(signal) {
  if (!node?.pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(node.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(-node.pid, signal);
    }
  } catch {
    /* already gone */
  }
}

function childRunning() {
  return Boolean(node && node.exitCode === null && node.signalCode === null);
}

async function waitForNodeDown(ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (!childRunning() && (await chainId()) === null) return true;
    await sleep(200);
  }
  return false;
}

async function stopNode() {
  if (!childRunning() && (await chainId()) === null) return true;

  log("\n[demo] stopping the local node …");
  signalNode("SIGTERM");
  if (await waitForNodeDown(5_000)) return true;

  log("[demo] the node did not stop; forcing it.");
  signalNode("SIGKILL");
  return waitForNodeDown(2_000);
}

class Cancelled extends Error {
  constructor(signal) {
    super(`stopped by ${signal}`);
    this.signal = signal;
    this.code = signal === "SIGINT" ? 130 : 143;
  }
}

process.once("SIGINT", () => {
  signalReceived = "SIGINT";
});
process.once("SIGTERM", () => {
  signalReceived = "SIGTERM";
});

function runDemo(title, file) {
  log("");
  rule();
  log(`  ${title}`);
  rule();
  const result = spawnSync(process.execPath, [file], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, LOCAL_RPC_URL: RPC },
  });
  if (result.error) throw result.error;
  if (result.signal === "SIGINT" || result.signal === "SIGTERM" || signalReceived) {
    throw new Cancelled(result.signal ?? signalReceived);
  }
  if (result.status !== 0) {
    throw new Error(`${title} failed (exit code ${result.status})`);
  }
}

// --- run ------------------------------------------------------------------
log("");
rule();
log("  CRYPTO-LAB DEMO — local chain only, fake money");
rule();

let completed = false;
let stopped = true;
let cancelled = null;

try {
  let running = await chainId();
  if (running === LOCAL_CHAIN_ID) usedExisting = true;
  if (signalReceived) throw new Cancelled(signalReceived);
  if (running === LOCAL_CHAIN_ID) {
    log("\n[demo] a local node is already running; using it and leaving it up.");
  } else if (running !== null) {
    throw new Error(
      `Port ${PORT} answers with chain id ${running}, not the local chain ${LOCAL_CHAIN_ID}. Stop that process first.`
    );
  } else {
    log("\n[demo] starting a local node …");
    const npx = process.platform === "win32" ? "npx.cmd" : "npx";
    node = spawn(npx, ["hardhat", "node", "--port", String(PORT)], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    node.stdout.on("data", (chunk) => {
      nodeOutput = (nodeOutput + chunk).slice(-4_000);
    });
    node.stderr.on("data", (chunk) => {
      nodeOutput = (nodeOutput + chunk).slice(-4_000);
    });
    startedHere = true;

    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      if (signalReceived) throw new Cancelled(signalReceived);
      if (node.exitCode !== null) {
        throw new Error(`The local node stopped early.\n\n${nodeTail()}`);
      }
      running = await chainId();
      if (running === LOCAL_CHAIN_ID) break;
      await sleep(250);
    }
    if (running !== LOCAL_CHAIN_ID) {
      throw new Error(`The local node did not start in 60 seconds.\n\n${nodeTail()}`);
    }
    log(`[demo] node ready at ${RPC} (chain id ${LOCAL_CHAIN_ID}).`);
  }

  if (signalReceived) throw new Cancelled(signalReceived);
  runDemo("1/2  PERMISSION TRAP", "scam-lab/permission-trap/reproduce.mjs");
  runDemo("2/2  HONEYPOT", "scam-lab/honeypot/reproduce.mjs");
  completed = true;
} catch (err) {
  if (err instanceof Cancelled) {
    cancelled = err;
  } else {
    console.error(`\nDEMO FAILED — ${err.message}`);
    process.exitCode = 1;
  }
} finally {
  if (startedHere) {
    stopping = true;
    stopped = await stopNode();
    if (!stopped) {
      console.error("\nDEMO FAILED — the local node is still running on port 8545.");
      process.exitCode = 1;
    }
  }
}

if (cancelled) {
  log("");
  rule();
  log(`  DEMO CANCELLED — stopped by ${cancelled.signal === "SIGINT" ? "Ctrl+C" : "SIGTERM"}.`);
  log(stopped
    ? startedHere
      ? "  The local node is stopped."
      : usedExisting
        ? "  Your existing local node is still running."
        : "  No local node was started."
    : "  The local node is still running on port 8545.");
  rule();
  if (stopped) process.exitCode = cancelled.code;
} else if (completed && stopped) {
  log("");
  rule();
  log("  DONE — both demos ran on the local chain.");
  log("  No real money. No mainnet.");
  log(startedHere
    ? "  The local node is stopped."
    : "  Your existing local node is still running.");
  rule();
}
