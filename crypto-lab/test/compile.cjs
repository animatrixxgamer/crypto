const { readFileSync } = require("node:fs");
const { basename, join } = require("node:path");
const solc = require("solc");

/**
 * Compile one Solidity file with solc and return { abi, bytecode }.
 * filePath is absolute or relative to the process cwd.
 */
function compileContract(filePath, contractName) {
  const source = readFileSync(filePath, "utf8");
  const fileName = basename(filePath);
  const input = {
    language: "Solidity",
    sources: { [fileName]: { content: source } },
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
  const c = out.contracts[fileName][contractName];
  if (!c) throw new Error(`contract ${contractName} not found in ${fileName}`);
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
}

module.exports = { compileContract };
