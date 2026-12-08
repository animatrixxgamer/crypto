/**
 * compile.mjs — compile MyFunToken.sol with solc. Shared by deploy.mjs.
 * No network, no keys.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import solc from "solc";

const HERE = dirname(fileURLToPath(import.meta.url));

export function compileMyFunToken() {
  const source = readFileSync(join(HERE, "MyFunToken.sol"), "utf8");
  const input = {
    language: "Solidity",
    sources: { "MyFunToken.sol": { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input)));

  for (const err of output.errors ?? []) {
    if (err.severity === "error") {
      console.error(err.formattedMessage);
      throw new Error("compilation failed");
    }
  }

  const contract = output.contracts["MyFunToken.sol"]["MyFunToken"];
  if (!contract?.evm?.bytecode?.object) throw new Error("no bytecode produced");

  return {
    abi: contract.abi,
    bytecode: "0x" + contract.evm.bytecode.object,
  };
}
