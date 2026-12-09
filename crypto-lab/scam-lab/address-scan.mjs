#!/usr/bin/env node
/**
 * address-scan.mjs — score a token from its contract address only.
 *
 * No source code needed. Three sources:
 *   1. on-chain calls (RPC): is it a contract, name, symbol, supply, owner
 *   2. GoPlus Security API: honeypot simulation, taxes, owner powers
 *   3. DexScreener API: liquidity, volume, price
 *
 * Usage (usually through detect.mjs):
 *   node scam-lab/detect.mjs --address 0xADDRESS --chain ethereum
 *
 * It is a signal, not a verdict. Public APIs can be wrong or stale.
 */
import { ethers } from "ethers";

// chain name -> { id, rpc, explorer, goplus (chain id string) }
const CHAINS = {
  ethereum: { id: 1, rpc: "https://ethereum-rpc.publicnode.com", explorer: "https://etherscan.io", goplus: "1" },
  bsc: { id: 56, rpc: "https://bsc-rpc.publicnode.com", explorer: "https://bscscan.com", goplus: "56" },
  polygon: { id: 137, rpc: "https://polygon-bor-rpc.publicnode.com", explorer: "https://polygonscan.com", goplus: "137" },
  arbitrum: { id: 42161, rpc: "https://arbitrum-one-rpc.publicnode.com", explorer: "https://arbiscan.io", goplus: "42161" },
  base: { id: 8453, rpc: "https://base-rpc.publicnode.com", explorer: "https://basescan.org", goplus: "8453" },
  optimism: { id: 10, rpc: "https://optimism-rpc.publicnode.com", explorer: "https://optimistic.etherscan.io", goplus: "10" },
  avalanche: { id: 43114, rpc: "https://avalanche-c-chain-rpc.publicnode.com", explorer: "https://snowtrace.io", goplus: "43114" },
  local: { id: 31337, rpc: "http://127.0.0.1:8545", explorer: null, goplus: "31337" },
};

// our chain name -> DexScreener chainId
const DEX_CHAIN = {
  ethereum: "ethereum",
  bsc: "bsc",
  polygon: "polygon",
  arbitrum: "arbitrum",
  base: "base",
  optimism: "optimism",
  avalanche: "avalanche",
};

const REAL_TOKENS = {
  USDT: { chain: "ethereum", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
  USDC: { chain: "ethereum", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
};

const colour = (s, c) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
const RED = "31", YEL = "33", GRN = "32", DIM = "2", BOLD = "1", CYA = "36";

const WEIGHT = { HIGH: 30, MEDIUM: 12, LOW: 4 };
const ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 };

// --- small helpers --------------------------------------------------------
async function getJson(url, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function call(provider, to, fn, args = []) {
  const iface = new ethers.Interface([`function ${fn}`]);
  try {
    const data = await provider.call({ to, data: iface.encodeFunctionData(fn.split("(")[0], args) });
    return iface.decodeFunctionResult(fn.split("(")[0], data);
  } catch {
    return null;
  }
}

const pct = (n) => `${(Number(n) * 100).toFixed(2)}%`;
const usd = (n) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${Number(n).toFixed(0)}`;

// --- on-chain read --------------------------------------------------------
async function readChain(address, chainName, rpcOverride) {
  const cfg = CHAINS[chainName];
  const provider = new ethers.JsonRpcProvider(rpcOverride || cfg.rpc, cfg.id, {
    staticNetwork: true,
  });
  const out = { chain: chainName, chainId: cfg.id, rpc: rpcOverride || cfg.rpc, findings: [] };

  const code = await provider.getCode(address);
  out.isContract = code && code !== "0x";
  if (!out.isContract) {
    out.findings.push({
      id: "NOT-A-CONTRACT",
      severity: "HIGH",
      why: "There is no contract code at this address. It is a normal wallet, not a token. Anyone who 'sells' you this is lying.",
    });
    return out;
  }
  out.codeSize = (code.length - 2) / 2;

  const [name, symbol, decimals, supply, owner] = await Promise.all([
    call(provider, address, "name() returns (string)"),
    call(provider, address, "symbol() returns (string)"),
    call(provider, address, "decimals() returns (uint8)"),
    call(provider, address, "totalSupply() returns (uint256)"),
    call(provider, address, "owner() returns (address)"),
  ]);

  out.name = name?.[0] ?? null;
  out.symbol = symbol?.[0] ?? null;
  out.decimals = decimals ? Number(decimals[0]) : null;
  out.supply = supply ? Number(ethers.formatUnits(supply[0], out.decimals ?? 18)) : null;
  out.owner = owner?.[0] ?? null;

  if (!out.name && !out.symbol && !out.decimals) {
    out.notToken = true;
    out.findings.push({
      id: "NOT-A-TOKEN",
      severity: "HIGH",
      why: "The address has code but does not answer name()/symbol()/decimals(). It is probably not a token. Do not send money to it.",
    });
    return out;
  }

  const zero = "0x0000000000000000000000000000000000000000";
  if (out.owner && out.owner !== zero) {
    out.findings.push({
      id: "OWNER-SET",
      severity: "LOW",
      why: `An owner address is set (${out.owner}). The owner may keep special powers. Check GoPlus flags below.`,
    });
  } else if (owner) {
    out.findings.push({
      id: "OWNER-RENOUNCED",
      severity: "INFO",
      why: "Owner is the zero address. Nobody can use owner-only functions.",
    });
  }

  // impersonation: right name, wrong address
  const sym = (out.symbol || "").toUpperCase();
  const fake = ["USDT", "USDC", "BTC", "WBTC", "ETH", "DAI"].includes(sym);
  const real = REAL_TOKENS[sym];
  if (fake && !(real && real.address.toLowerCase() === address.toLowerCase())) {
    out.findings.push({
      id: "IMPERSONATION",
      severity: "HIGH",
      why: `Symbol "${out.symbol}" copies a major asset, but the address is not the real one (${real ? real.address : "n/a"}). This is a fake token.`,
    });
  }

  return out;
}

// --- GoPlus ---------------------------------------------------------------
async function readGoPlus(address, chainName) {
  const cfg = CHAINS[chainName];
  const url = `https://api.gopluslabs.io/api/v1/token_security/${cfg.goplus}?contract_addresses=${address}`;
  const json = await getJson(url);
  const result = json?.result?.[address.toLowerCase()];
  if (!result) return { ok: false, note: "no data for this address" };

  const f = [];
  const add = (id, severity, why) => f.push({ id, severity, why });
  const flag = (k) => String(result[k] ?? "0") === "1";

  if (flag("is_honeypot")) add("HONEYPOT", "HIGH", "GoPlus simulated a sell and it failed. You can buy, you cannot sell.");
  if (flag("cannot_sell_all")) add("CANNOT-SELL-ALL", "HIGH", "You cannot sell your full balance. Part of the money stays trapped.");
  if (flag("owner_change_balance")) add("OWNER-SET-BALANCE", "HIGH", "The owner can change any holder's balance directly.");
  if (flag("hidden_owner")) add("HIDDEN-OWNER", "HIGH", "A hidden owner exists. 'Renounced' is not true here.");
  if (flag("transfer_pausable")) add("PAUSABLE", "MEDIUM", "The owner can pause all transfers.");
  if (flag("is_blacklisted")) add("BLACKLIST", "HIGH", "The owner can freeze chosen addresses.");
  if (flag("selfdestruct")) add("SELFDESTRUCT", "MEDIUM", "The contract can be destroyed.");
  if (flag("is_mintable")) add("MINTABLE", "MEDIUM", "Supply can be increased, so your share can be diluted.");
  if (flag("can_take_back_ownership")) add("TAKE-BACK-OWNERSHIP", "MEDIUM", "Ownership can be taken back after renouncing.");
  if (flag("external_call")) add("EXTERNAL-CALL", "MEDIUM", "The contract calls outside code. Behaviour can change.");
  if (flag("is_proxy")) add("PROXY", "MEDIUM", "Upgradeable contract. The code can be replaced later.");
  if (String(result.is_open_source ?? "0") === "0")
    add("NOT-OPEN-SOURCE", "HIGH", "Source code is not published. You cannot read what it does.");
  if (flag("trading_cooldown")) add("TRADING-COOLDOWN", "LOW", "Trades have a cooldown timer. Sellers can be queued.");
  if (flag("slippage_modifiable")) add("TAX-MODIFIABLE", "MEDIUM", "The tax can be changed after you buy.");

  const buy = Number(result.buy_tax ?? 0);
  const sell = Number(result.sell_tax ?? 0);
  if (sell >= 0.3) add("SELL-TAX-PROHIBITIVE", "HIGH", `Sell tax is ${pct(sell)}. Almost all of your money is taken.`);
  else if (sell >= 0.1) add("SELL-TAX-HIGH", "MEDIUM", `Sell tax is ${pct(sell)}, much higher than a normal swap fee.`);
  else if (buy >= 0.1 || sell >= 0.05) add("TAX-HIGH", "LOW", `Buy tax ${pct(buy)}, sell tax ${pct(sell)}.`);

  const top = result.holders?.[0];
  if (top && Number(top.percent) >= 0.5)
    add("HOLDER-CONCENTRATION", "MEDIUM", `One holder owns ${pct(top.percent)} of supply. They can dump on you.`);
  else if (result.holder_count && Number(result.holder_count) < 50)
    add("FEW-HOLDERS", "LOW", `Only ${result.holder_count} holders. Very thin market.`);

  if (String(result.is_in_dex) === "0") add("NO-DEX-PAIR", "LOW", "No DEX pair found by GoPlus. You may not be able to sell.");
  if (result.lp_holders?.[0] && String(result.lp_holders[0].is_locked) === "0" && Number(result.lp_holders[0].percent) > 0.5)
    add("LP-UNLOCKED", "MEDIUM", "Most liquidity is unlocked. The owner can pull it out at any time (rug).");

  return {
    ok: true,
    findings: f,
    raw: {
      honeypot: result.is_honeypot,
      openSource: result.is_open_source,
      mintable: result.is_mintable,
      buyTax: buy,
      sellTax: sell,
      holders: result.holder_count,
      lpLocked: result.lp_holders?.[0]?.is_locked,
      lpPercent: result.lp_holders?.[0]?.percent,
    },
  };
}

// --- DexScreener ----------------------------------------------------------
async function readDex(address, chainName) {
  const json = await getJson(`https://api.dexscreener.com/latest/dex/tokens/${address}`);
  const all = (json?.pairs ?? []).filter((p) => p.chainId);
  if (!all.length) return { ok: false, note: "no DEX pair found" };

  // The same address can exist on other chains. Keep only our chain's pairs.
  // If there is none, say so. Do not use another chain's prices as a proxy.
  const want = DEX_CHAIN[chainName];
  const onChain = all.filter((p) => p.chainId === want);
  if (want && !onChain.length) {
    const seen = [...new Set(all.map((p) => p.chainId))].join(", ");
    return { ok: false, note: `no ${want} pair; pairs exist only on: ${seen}` };
  }
  const pairs = onChain.length ? onChain : all;

  pairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
  const p = pairs[0];
  const liquidity = Number(p.liquidity?.usd ?? 0);
  const findings = [];
  if (liquidity < 5000)
    findings.push({
      id: "LIQUIDITY-DUST",
      severity: "HIGH",
      why: `The best pair holds ${usd(liquidity)} of liquidity. A small sell will crash the price, or fail.`,
    });
  else if (liquidity < 50000)
    findings.push({ id: "LOW-LIQUIDITY", severity: "MEDIUM", why: `Liquidity is only ${usd(liquidity)}. Big sells will move the price a lot.` });

  if (p.pairCreatedAt && Date.now() - p.pairCreatedAt < 3 * 24 * 3600 * 1000)
    findings.push({ id: "NEW-PAIR", severity: "MEDIUM", why: "The pair is less than 3 days old. New pairs are the most common rug pull." });

  return {
    ok: true,
    findings,
    raw: {
      dex: p.dexId,
      pair: p.pairAddress,
      liquidity,
      fdv: Number(p.fdv ?? 0),
      priceUsd: p.priceUsd,
      volume24h: Number(p.volume?.h24 ?? 0),
      change24h: Number(p.priceChange?.h24 ?? 0),
      pairs: pairs.length,
      created: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString().slice(0, 10) : null,
    },
  };
}

// --- report ---------------------------------------------------------------
export async function runAddressScan(address, opts = {}) {
  const chainName = (opts.chain || "ethereum").toLowerCase();
  // opts.chain may be "ethereum" or a numeric id; normalise later.
  if (!CHAINS[chainName]) {
    console.error(`Unknown chain "${chainName}". Pick one: ${Object.keys(CHAINS).join(", ")}`);
    return 1;
  }
  if (!ethers.isAddress(address)) {
    console.error(`"${address}" is not a valid EVM address.`);
    return 1;
  }
  address = ethers.getAddress(address);
  const cfg = CHAINS[chainName];

  const say = (...args) => { if (!opts.json) console.log(...args); };

  say("");
  say(colour("  crypto-lab · address risk scanner", BOLD));
  say(colour("  Reads on-chain state + GoPlus + DexScreener. No source code needed.", DIM));
  say("");
  say(`  address  ${colour(address, CYA)}`);
  say(`  chain    ${chainName} (${cfg.id})`);
  if (cfg.explorer) say(colour(`  explorer ${cfg.explorer}/token/${address}`, DIM));
  say("");

  const problems = [];
  const findings = [];
  const collect = (r) => {
    if (r?.findings) findings.push(...r.findings);
  };

  // 1. chain
  let chainRes = null;
  try {
    chainRes = await readChain(address, chainName, opts.rpc);
    collect(chainRes);
  } catch (e) {
    problems.push(`on-chain read failed: ${e.shortMessage || e.message}`);
  }

  if (chainRes?.isContract) {
    say(colour("  CONTRACT (from the chain)", BOLD));
    say(`    name        ${chainRes.name ?? colour("n/a", DIM)}`);
    say(`    symbol      ${chainRes.symbol ?? colour("n/a", DIM)}`);
    say(`    supply      ${chainRes.supply?.toLocaleString() ?? colour("n/a", DIM)}`);
    say(`    owner       ${chainRes.owner ?? colour("none / no owner()", DIM)}`);
    say(`    code size   ${chainRes.codeSize} bytes`);
    say("");
  }

  // 2. GoPlus
  let goplus = null;
  try {
    goplus = await readGoPlus(address, chainName);
    if (!goplus.ok) problems.push(`GoPlus: ${goplus.note}`);
    else collect(goplus);
  } catch (e) {
    problems.push(`GoPlus unreachable (${e.message})`);
  }

  // 3. DexScreener
  let dex = null;
  try {
    dex = await readDex(address, chainName);
    if (!dex.ok) problems.push(`DexScreener: ${dex.note}`);
    else collect(dex);
  } catch (e) {
    problems.push(`DexScreener unreachable (${e.message})`);
  }

  if (goplus?.ok) {
    say(colour("  GOPLUS (automated honeypot test + owner powers)", BOLD));
    const r = goplus.raw;
    const yes = (v) => (String(v) === "1" ? colour("yes", RED) : "no");
    say(`    honeypot          ${yes(r.honeypot)}`);
    say(`    open source       ${String(r.openSource) === "1" ? "yes" : colour("no", YEL)}`);
    say(`    mintable          ${yes(r.mintable)}`);
    say(`    buy / sell tax    ${pct(r.buyTax)} / ${pct(r.sellTax)}`);
    say(`    holders           ${r.holders ?? "?"}`);
    if (r.lpPercent != null) say(`    top LP locked     ${String(r.lpLocked) === "1" ? "yes" : colour("no", YEL)} (${pct(r.lpPercent)})`);
    say("");
  }

  if (dex?.ok) {
    say(colour("  MARKET (DexScreener)", BOLD));
    const r = dex.raw;
    say(`    best pair         ${r.dex} ${r.pair}`);
    say(`    liquidity         ${usd(r.liquidity)}  (${r.pairs} pair${r.pairs > 1 ? "s" : ""})`);
    say(`    price             $${r.priceUsd ?? "?"}`);
    say(`    24h volume        ${usd(r.volume24h)}`);
    say(`    24h change        ${r.change24h > 0 ? "+" : ""}${r.change24h.toFixed(2)}%`);
    say(`    pair age          ${r.created ?? "?"}`);
    say("");
  }

  // 4. score
  const total = findings.reduce((n, f) => n + (WEIGHT[f.severity] ?? 0), 0);
  const risk = Math.min(100, total);
  const verdict = risk >= 60 ? "HIGH RISK" : risk >= 25 ? "SUSPICIOUS" : "NO KNOWN-BAD SIGNALS";

  if (opts.json) {
    console.log(JSON.stringify({
      address,
      chain: chainName,
      chainId: cfg.id,
      contract: chainRes ? {
        name: chainRes.name, symbol: chainRes.symbol, decimals: chainRes.decimals,
        supply: chainRes.supply, owner: chainRes.owner, isContract: chainRes.isContract,
        codeSize: chainRes.codeSize,
      } : null,
      goplus: goplus?.raw ?? null,
      dexscreener: dex?.raw ?? null,
      score: risk,
      verdict,
      findings: findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]),
      couldNotCheck: problems,
    }, null, 2));
    return risk >= 60 ? 2 : 0;
  }

  const label =
    risk >= 60 ? colour("HIGH RISK", RED) :
    risk >= 25 ? colour("SUSPICIOUS", YEL) :
                 colour("NO KNOWN-BAD SIGNALS", GRN);

  console.log(colour(`  FINDINGS  —  score ${risk}/100  ${label}`, BOLD));
  if (!findings.length) {
    console.log(colour("    nothing bad in the public data. That is not proof of safety.", DIM));
  } else {
    findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
    for (const f of findings) {
      const tag = f.severity === "HIGH" ? colour("HIGH  ", RED)
                : f.severity === "MEDIUM" ? colour("MEDIUM", YEL)
                : f.severity === "LOW" ? colour("LOW   ", DIM)
                : colour("INFO  ", GRN);
      console.log(`    ${tag} ${f.id}`);
      console.log(colour(`           ${f.why}`, DIM));
    }
  }

  if (problems.length) {
    console.log("");
    console.log(colour("  COULD NOT CHECK", YEL));
    for (const p of problems) console.log(colour(`    - ${p}`, DIM));
  }

  console.log("");
  console.log(colour("  A score is not an audit. Before you buy, check the source, the", DIM));
  console.log(colour("  permissions (Tronscan > Permissions for TRON) and the liquidity lock.", DIM));
  console.log("");

  return risk >= 60 ? 2 : 0;
}
