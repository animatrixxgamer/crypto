/**
 * lib.mjs — shared helpers for the flash-and-vanish demo.
 *
 * LOCAL CHAIN ONLY. The key below is a public Hardhat test key with fake ETH.
 * It must never hold real money.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import solc from "solc";
import { ethers } from "ethers";

const HERE = dirname(fileURLToPath(import.meta.url));

export const RPC = process.env.LOCAL_RPC_URL ?? "http://127.0.0.1:8545";
export const LOCAL_CHAIN = 31337n;

// Public Hardhat account #0. Fake ETH only. Never put a real key here.
export const OWNER_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

export const fmt = (v) => ethers.formatUnits(v, 18);

export function compile() {
  const source = readFileSync(
    join(HERE, "..", "contracts", "VanishingToken.sol"),
    "utf8"
  );
  const input = {
    language: "Solidity",
    sources: { "VanishingToken.sol": { content: source } },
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
  const c = out.contracts["VanishingToken.sol"]["VanishingToken"];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
}

/// Connect, but refuse every chain except the local chain (31337).
export async function connectLocal() {
  const provider = new ethers.JsonRpcProvider(RPC);
  let net;
  try {
    net = await provider.getNetwork();
  } catch {
    throw new Error(`no chain at ${RPC}. Start one:  npm run local:node`);
  }
  if (net.chainId !== LOCAL_CHAIN) {
    throw new Error(
      `chain id ${net.chainId}. This sample runs on the local chain only (31337).`
    );
  }
  return provider;
}
