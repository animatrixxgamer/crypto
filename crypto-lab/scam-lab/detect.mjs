#!/usr/bin/env node
/**
 * detect.mjs — static risk scanner for token contracts.
 *
 * Usage:
 *   node scam-lab/detect.mjs                  # scan the bundled samples + token/
 *   node scam-lab/detect.mjs path/to/File.sol # scan a specific file
 *   node scam-lab/detect.mjs --address 0x... [--chain ethereum] [--rpc URL]
 *                                             # scan a live token, no source needed
 *   node scam-lab/detect.mjs --address 0x... --json   # machine-readable output
 *
 * This is a linter, not an oracle. It reads source text and flags the code
 * patterns that show up in honeypots, rug pulls and impersonation tokens.
 * Real auditing reads the bytecode, permissions and liquidity too.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, basename, extname } from "node:path";

// --- Address mode: score a live token from on-chain + API data ------------
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.findIndex((a) => a === name);
  if (i === -1) return undefined;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
};

if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`
  crypto-lab · token risk scanner

  Source mode:
    node scam-lab/detect.mjs                    scan token/ and scam-lab/contracts/
    node scam-lab/detect.mjs path/File.sol      scan one file

  Address mode (no source code needed):
    node scam-lab/detect.mjs --address 0xTOKEN [--chain ethereum] [--rpc URL] [--json]

  Chains: ethereum (default), bsc, polygon, arbitrum, base, optimism, avalanche, local
  Exit codes: 0 = not high risk, 2 = high risk, 1 = bad input
`);
  process.exit(0);
}

if (argv.includes("--address") || argv.includes("-a")) {
  const addr = flag("--address") ?? flag("-a");
  if (!addr) {
    console.error("Usage: node scam-lab/detect.mjs --address 0xTOKEN [--chain ethereum] [--rpc URL]");
    process.exit(1);
  }
  const { runAddressScan } = await import("./address-scan.mjs");
  const code = await runAddressScan(addr, {
    chain: flag("--chain"),
    rpc: flag("--rpc"),
    json: argv.includes("--json"),
  });
  process.exit(code);
}

// --- Canonical contracts, for the impersonation check ---------------------
const REAL_TOKENS = {
  "USDT (TRC-20)": "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
  "USDT (ERC-20)": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  "USDC (ERC-20)": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
};

// --- Rules: each is a regex + explanation + severity ----------------------
const RULES = [
  {
    id: "SELL-BLOCK",
    severity: "HIGH",
    re: /require\s*\(\s*tradingEnabled|tradingEnabled\s*\)/g,
    why: "A trading switch the deployer controls. Sellers can be frozen at will (classic honeypot).",
  },
  {
    id: "SILENT-FALSE",
    severity: "HIGH",
    re: /return\s+false\s*;/g,
    why: "transfer() can report success without moving tokens. Wallets show a 'sent' tx that did nothing.",
  },
  {
    id: "BLACKLIST",
    severity: "HIGH",
    re: /blacklist|isBlacklisted|setBlacklist/gi,
    why: "Owner can freeze arbitrary holders, so nobody can exit if the address is flagged.",
  },
  {
    id: "UNLIMITED-MINT",
    severity: "HIGH",
    re: /function\s+mint\s*\([^)]*\)[^{]*\{[\s\S]{0,400}?msg\.sender\s*==\s*owner/g,
    why: "Owner-only mint with no cap: supply can be inflated and dumped on buyers.",
  },
  {
    id: "PERMISSION-OVERRIDE",
    severity: "HIGH",
    re: /ownerPermission|setOwnerPermission/g,
    why: "A separate key can sign for an account. The balance is visible but the holder cannot move it (TRON permission trap).",
  },
  {
    id: "OWNER-SET-BALANCE",
    severity: "HIGH",
    re: /msg\.sender\s*==\s*owner(?:(?!\bfunction\b)[\s\S]){0,400}?balanceOf\s*\[\s*[^\]]+\s*\]\s*(?:\+|-)?=\s*[^=]/g,
    why: "An owner check and a balance write sit in the same function. The owner can write a balance the holder never bought (owner-set-balance).",
  },
  {
    id: "OWNER-BURN",
    severity: "HIGH",
    re: /balanceOf\s*\[\s*(?!msg\.sender\b)[^\]]*\]\s*=\s*0\s*;/g,
    why: "The contract can set another holder's balance to zero. The owner can erase a balance without the holder's signature (burn-from-anyone).",
  },
  {
    id: "SELFDESTRUCT",
    severity: "HIGH",
    re: /selfdestruct\s*\(/g,
    why: "The contract can be destroyed and its balance swept by the owner.",
  },
  {
    id: "DELEGATECALL",
    severity: "HIGH",
    re: /delegatecall\s*\(/g,
    why: "Arbitrary code can replace the contract's behaviour after you've bought in.",
  },
  {
    id: "MAX-TX",
    severity: "MEDIUM",
    re: /maxTxAmount|maxWallet|maxBuy|maxSell/gi,
    why: "Transfer caps are often used to let buyers in but block sellers out.",
  },
  {
    id: "PAUSABLE",
    severity: "MEDIUM",
    re: /\bpause\s*\(|\bpaused\b|whenNotPaused/gi,
    why: "Owner can pause all transfers, trapping holders.",
  },
  {
    id: "FEE-SETTER",
    severity: "MEDIUM",
    re: /setFee|_taxFee|buyFee|sellFee|marketingFee/gi,
    why: "Mutable fees can be raised to 99% after launch (fee rug).",
  },
  {
    id: "WHITELIST",
    severity: "MEDIUM",
    re: /whitelist|isWhitelisted/gi,
    why: "A whitelist usually means 'insiders can sell, you cannot'.",
  },
  {
    id: "LOW-LEVEL-CALL",
    severity: "LOW",
    re: /\.call\s*\{/g,
    why: "Low-level calls bypass type checks; review what is being called.",
  },
];

// Impersonation: name/symbol pretending to be a major asset.
const IMPERSONATION = [
  { re: /name\s*=\s*"[^"]*(tether|usdt|usdc|bitcoin|ethereum)[^"]*"/i, why: "Contract name mimics a major asset." },
  { re: /symbol\s*=\s*"(USDT|USDC|BTC|ETH|WBTC)"/g, why: "Symbol impersonates a major asset." },
];

const colour = (s, c) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
const RED = "31", YEL = "33", GRN = "32", DIM = "2", BOLD = "1";

function collectFiles(arg) {
  if (arg) return [arg];
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (extname(p) === ".sol") out.push(p);
    }
  };
  walk("scam-lab/contracts");
  try { walk("token"); } catch { /* token dir optional */ }
  return out;
}

function scanSource(source) {
  const findings = [];

  for (const rule of RULES) {
    const matches = [...source.matchAll(rule.re)];
    if (matches.length) {
      findings.push({
        id: rule.id,
        severity: rule.severity,
        why: rule.why,
        count: matches.length,
      });
    }
  }

  // One finding for impersonation, even when the name and the symbol both match.
  const impWhy = IMPERSONATION.filter((imp) => imp.re.test(source)).map((imp) => imp.why);
  if (impWhy.length) {
    findings.push({
      id: "IMPERSONATION",
      severity: "HIGH",
      why:
        impWhy.join(" ") +
        " Compare the contract address to the canonical one before trusting it.",
      count: impWhy.length,
    });
  }

  return findings;
}

function score(findings) {
  const weight = { HIGH: 30, MEDIUM: 12, LOW: 4 };
  const total = findings.reduce((n, f) => n + (weight[f.severity] ?? 0), 0);
  return Math.min(100, total);
}

function report(file, findings) {
  const risk = score(findings);
  const label =
    risk >= 60 ? colour("HIGH RISK", RED) :
    risk >= 25 ? colour("SUSPICIOUS", YEL) :
                 colour("LOOKS OK (for source)", GRN);

  console.log("");
  console.log(colour(`  ${basename(file)}`, BOLD) + colour(`  —  score ${risk}/100  ${label}`, DIM));

  if (!findings.length) {
    console.log(colour("    no known-bad patterns found in source", GRN));
    return risk;
  }

  const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  for (const f of findings) {
    const tag = f.severity === "HIGH" ? colour("HIGH  ", RED)
              : f.severity === "MEDIUM" ? colour("MEDIUM", YEL)
              : colour("LOW   ", DIM);
    console.log(`    ${tag} ${f.id} (${f.count}x)`);
    console.log(colour(`           ${f.why}`, DIM));
  }
  return risk;
}

console.log("");
console.log(colour("  crypto-lab · token risk scanner", BOLD));
console.log(colour("  Static source analysis. Not an audit. Always check permissions + liquidity on-chain.", DIM));
console.log("");
console.log(colour("  Canonical contracts (anything else claiming these names is fake):", DIM));
for (const [name, addr] of Object.entries(REAL_TOKENS)) {
  console.log(colour(`    ${name.padEnd(16)} ${addr}`, DIM));
}

const files = collectFiles(process.argv[2]);
let highRisk = 0;

for (const file of files) {
  const findings = scanSource(readFileSync(file, "utf8"));
  const risk = report(file, findings);
  if (risk >= 60) highRisk++;
}

console.log("");
console.log(colour(`  Scanned ${files.length} file(s). ${highRisk} flagged HIGH RISK.`, BOLD));
console.log("");
