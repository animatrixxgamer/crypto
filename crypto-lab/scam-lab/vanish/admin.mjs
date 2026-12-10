#!/usr/bin/env node
/**
 * admin.mjs — local admin panel for the flash-and-vanish demo.
 *
 *   npm run local:node      # terminal 1
 *   npm run vanish:admin    # terminal 2, then open http://127.0.0.1:8787
 *
 * The panel deploys VanishingToken, writes a balance to an address, and
 * removes the balance when your timer ends. You can also remove it by hand.
 *
 * It asks for a password first. The password is ADMIN_PASSWORD, or a random
 * one that the panel prints at startup.
 *
 * To open the panel from a phone on the same Wi-Fi:
 *   npm run vanish:admin -- --lan
 * The panel then listens on every network card and prints the address to use.
 *
 * It is a labelled demo. Tell the person who watches that it is fake, on a
 * local chain, before you start.
 *
 * Refuses every chain except 31337.
 */
import http from "node:http";
import os from "node:os";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { ContractFactory, Wallet, NonceManager, isAddress, parseUnits } from "ethers";
import { RPC, OWNER_KEY, compile, fmt, connectLocal } from "./lib.mjs";

const LAN = process.argv.includes("--lan");
const PORT = Number(process.env.ADMIN_PORT ?? "8787");
const HOST = process.env.ADMIN_HOST ?? (LAN ? "0.0.0.0" : "127.0.0.1");
const MAX_SECONDS = 20 * 24 * 60 * 60; // 20 days, under the setTimeout limit
const COOKIE = "vanish_admin";

// Password: from the environment, or a random 6-digit code for this run.
const PASSWORD = process.env.ADMIN_PASSWORD ?? String(randomInt(100000, 1000000));
const SESSION = randomBytes(32).toString("hex");

const { abi, bytecode } = compile();
const provider = await connectLocal();
const owner = new NonceManager(new Wallet(OWNER_KEY, provider));
const ownerAddr = await owner.getAddress();

let demo = null; // { contract, address, target, waitSeconds, expiresAt, alive }
let timer = null;

const log = (s) => console.log(`  ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start({ to, seconds }) {
  const wait = Math.floor(Number(seconds));
  if (!Number.isFinite(wait) || wait < 1 || wait > MAX_SECONDS) {
    throw new Error(`time must be 1 to ${MAX_SECONDS} seconds`);
  }
  const target = to && String(to).trim() ? String(to).trim() : Wallet.createRandom().address;
  if (!isAddress(target)) throw new Error(`"${target}" is not a wallet address`);

  // A new run must not leave the old token with a balance on the chain.
  if (demo && demo.alive) await vanish();

  const contract = await new ContractFactory(abi, bytecode, owner).deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();

  const amount = parseUnits("3000", 18);
  await (await contract.flash(target, amount)).wait();

  demo = { contract, address, target, waitSeconds: wait, expiresAt: Date.now() + wait * 1000, alive: true };
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    vanish().catch((e) => log(`auto-vanish failed: ${e.message}`));
  }, wait * 1000);

  log(`flash: ${address} -> ${target}, vanish in ${wait}s`);
  return state();
}

async function vanish() {
  if (!demo || !demo.alive) throw new Error("nothing to vanish");
  await (await demo.contract.unflash(demo.target)).wait();
  demo.alive = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  log(`vanish: ${demo.address} -> ${demo.target}`);
  return state();
}

async function state() {
  const out = {
    owner: ownerAddr,
    rpc: RPC,
    maxSeconds: MAX_SECONDS,
  };
  if (!demo) return out;

  let balance = "?";
  try {
    balance = fmt(await demo.contract.balanceOf(demo.target));
  } catch {
    balance = "?";
  }
  out.demo = {
    address: demo.address,
    target: demo.target,
    waitSeconds: demo.waitSeconds,
    expiresAt: demo.expiresAt,
    remainingMs: demo.alive ? Math.max(0, demo.expiresAt - Date.now()) : 0,
    alive: demo.alive,
    balance,
  };
  return out;
}

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    ...headers,
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 10_000) reject(new Error("body too large"));
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("bad JSON");
  }
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

const digest = (s) => createHash("sha256").update(String(s)).digest();

function passwordOk(given) {
  return timingSafeEqual(digest(given), digest(PASSWORD));
}

function authed(req) {
  const token = cookies(req)[COOKIE];
  if (!token) return false;
  return timingSafeEqual(digest(token), digest(SESSION));
}

const LOGIN_PAGE = (error = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vanish admin — sign in</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: #0b0d12; color: #e8ecf3; }
  .banner { background: #7a1220; color: #ffe9ec; padding: 10px 18px; font-weight: 700;
            letter-spacing: .04em; text-align: center; }
  main { max-width: 420px; margin: 0 auto; padding: 40px 18px; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  p.sub { color: #9aa6b8; margin: 0 0 22px; font-size: 15px; }
  .card { background: #121722; border: 1px solid #222a3a; border-radius: 12px; padding: 18px; }
  label { display: block; font-size: 13px; color: #9aa6b8; margin-bottom: 6px;
          text-transform: uppercase; letter-spacing: .06em; }
  input { width: 100%; padding: 12px; border-radius: 9px; border: 1px solid #2b3550;
          background: #0d1119; color: #e8ecf3; font-size: 16px; }
  button { width: 100%; margin-top: 14px; cursor: pointer; border: 0; border-radius: 9px;
           padding: 12px 18px; font-size: 16px; font-weight: 600; background: #2f6bff; color: white; }
  .err { color: #ff8b8b; font-size: 14px; margin: 12px 0 0; }
  .small { font-size: 13px; color: #8b97aa; margin-top: 18px; }
</style>
</head>
<body>
<div class="banner">DEMO — LOCAL CHAIN ONLY · chain 31337 · fake money</div>
<main>
  <h1>Vanish admin panel</h1>
  <p class="sub">This panel writes a fake balance and erases it. It is a local demo.</p>
  <form class="card" method="post" action="/login">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" autofocus>
    <button type="submit">Open panel</button>
    ${error ? `<p class="err">${error}</p>` : ""}
  </form>
  <p class="small">The password is in the terminal where you started the panel.
     It is not a real account and it protects nothing of value.</p>
</main>
</body>
</html>`;

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vanish admin — local demo</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: #0b0d12; color: #e8ecf3; }
  .banner { background: #7a1220; color: #ffe9ec; padding: 10px 18px; font-weight: 700;
            letter-spacing: .04em; text-align: center; }
  main { max-width: 720px; margin: 0 auto; padding: 24px 18px 48px; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  p.sub { color: #9aa6b8; margin: 0 0 22px; }
  .card { background: #121722; border: 1px solid #222a3a; border-radius: 12px;
          padding: 18px; margin-bottom: 16px; }
  label { display: block; font-size: 13px; color: #9aa6b8; margin-bottom: 6px;
          text-transform: uppercase; letter-spacing: .06em; }
  input, select { width: 100%; padding: 11px 12px; border-radius: 9px;
          border: 1px solid #2b3550; background: #0d1119; color: #e8ecf3; font-size: 16px; }
  .row { display: flex; gap: 10px; flex-wrap: wrap; }
  .row > div { flex: 1 1 160px; }
  .presets { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .presets button { flex: 0 0 auto; padding: 7px 12px; font-size: 14px; }
  button { cursor: pointer; border: 0; border-radius: 9px; padding: 12px 18px;
           font-size: 16px; font-weight: 600; background: #2f6bff; color: white; }
  button.secondary { background: #232c40; color: #dfe6f2; }
  button.danger { background: #b3232f; }
  button:disabled { opacity: .45; cursor: not-allowed; }
  .status { display: grid; grid-template-columns: 130px 1fr; gap: 8px 14px; }
  .status dt { color: #9aa6b8; font-size: 14px; }
  .status dd { margin: 0; font-family: ui-monospace, Menlo, monospace; font-size: 14px;
               overflow-wrap: anywhere; }
  .big { font-size: 30px; font-weight: 700; letter-spacing: .02em; }
  .ok { color: #57d38c; } .gone { color: #ff8b8b; }
  .warn { font-size: 14px; color: #f0c674; }
  .small { font-size: 13px; color: #8b97aa; }
</style>
</head>
<body>
<div class="banner">DEMO — LOCAL CHAIN ONLY · chain 31337 · fake money</div>
<main>
  <h1>Vanish admin panel</h1>
  <p class="sub">Write a fake balance to a wallet, then erase it when your timer ends.
     Tell the person who watches that it is a local demo.</p>

  <div class="card">
    <label for="to">Target wallet address (leave empty for a random one)</label>
    <input id="to" placeholder="0x…" autocomplete="off" spellcheck="false">

    <div class="row" style="margin-top:14px">
      <div>
        <label for="time">Time until the balance vanishes</label>
        <input id="time" type="number" min="1" step="1" value="10">
      </div>
      <div>
        <label for="unit">Unit</label>
        <select id="unit">
          <option value="1">seconds</option>
          <option value="60">minutes</option>
          <option value="3600">hours</option>
          <option value="86400">days</option>
        </select>
      </div>
    </div>
    <div class="presets">
      <button class="secondary" data-sec="10">10 sec</button>
      <button class="secondary" data-sec="60">1 min</button>
      <button class="secondary" data-sec="600">10 min</button>
      <button class="secondary" data-sec="3600">1 hour</button>
      <button class="secondary" data-sec="86400">1 day</button>
    </div>
    <p class="small" style="margin:14px 0 16px">Max 20 days. The timer runs only while this
       panel and the local node stay open. If you close them, nothing vanishes by itself.</p>
    <button id="start">Deploy token and flash</button>
    <button id="stop" class="danger" disabled>Vanish now</button>
  </div>

  <div class="card">
    <label>Live status</label>
    <dl class="status">
      <dt>Token address</dt><dd id="address">—</dd>
      <dt>Target</dt><dd id="target">—</dd>
      <dt>Balance</dt><dd id="balance" class="big">—</dd>
      <dt>Timer</dt><dd id="timer">—</dd>
      <dt>Owner</dt><dd id="owner">—</dd>
    </dl>
    <p class="warn" id="msg" style="margin-bottom:0">Import the token address in the target wallet to see the number.</p>
  </div>

  <p class="small">This token has no market and no value. Never show it to anyone as real money.</p>
</main>
<script>
const $ = (id) => document.getElementById(id);
let last = null;

for (const b of document.querySelectorAll("[data-sec]")) {
  b.onclick = () => {
    const sec = Number(b.dataset.sec);
    if (sec % 86400 === 0) { $("time").value = sec / 86400; $("unit").value = "86400"; }
    else if (sec % 3600 === 0) { $("time").value = sec / 3600; $("unit").value = "3600"; }
    else if (sec % 60 === 0) { $("time").value = sec / 60; $("unit").value = "60"; }
    else { $("time").value = sec; $("unit").value = "1"; }
  };
}

function clock(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600),
        m = Math.floor(s % 3600 / 60), x = s % 60;
  const parts = [];
  if (d) parts.push(d + "d");
  if (d || h) parts.push(h + "h");
  if (d || h || m) parts.push(m + "m");
  parts.push(x + "s");
  return parts.join(" ");
}

async function post(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" },
                                body: JSON.stringify(body || {}) });
  if (r.status === 401) { location.reload(); throw new Error("password needed"); }
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "request failed");
  return data;
}

async function refresh() {
  try {
    const r = await fetch("/api/state");
    if (r.status === 401) { location.reload(); return; }
    const s = await r.json();
    last = s;
    $("owner").textContent = s.owner + "  (" + s.rpc + ")";
    if (!s.demo) return;
    const d = s.demo;
    $("address").textContent = d.address;
    $("target").textContent = d.target;
    $("balance").textContent = d.balance + " FUN";
    $("balance").className = "big " + (d.alive ? "ok" : "gone");
    $("timer").textContent = d.alive ? clock(d.remainingMs) + " left" : "balance vanished";
    $("stop").disabled = !d.alive;
  } catch (e) {
    $("msg").textContent = "Panel cannot reach the server: " + e.message;
  }
}

$("start").onclick = async () => {
  $("start").disabled = true;
  $("msg").textContent = "Deploying and flashing…";
  try {
    await post("/api/start", {
      to: $("to").value.trim(),
      seconds: Number($("time").value) * Number($("unit").value),
    });
    $("msg").textContent = "Done. Import the token address in the wallet. Tell the person it is a demo.";
    await refresh();
  } catch (e) {
    $("msg").textContent = "Error: " + e.message;
  } finally {
    $("start").disabled = false;
  }
};

$("stop").onclick = async () => {
  $("stop").disabled = true;
  try {
    await post("/api/vanish");
    $("msg").textContent = "Balance erased. The holder signed nothing.";
    await refresh();
  } catch (e) {
    $("msg").textContent = "Error: " + e.message;
  }
};

refresh();
setInterval(refresh, 1000);
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;

    if (path === "/login" && req.method === "GET") {
      return send(res, 200, "text/html; charset=utf-8", LOGIN_PAGE());
    }

    if (path === "/login" && req.method === "POST") {
      const body = new URLSearchParams(await readBody(req));
      if (!passwordOk(body.get("password") ?? "")) {
        await sleep(400); // slow down guessing
        return send(res, 401, "text/html; charset=utf-8", LOGIN_PAGE("Wrong password."));
      }
      return send(res, 303, "text/plain", "", {
        location: "/",
        "set-cookie": `${COOKIE}=${SESSION}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`,
      });
    }

    if (!authed(req)) {
      if (path.startsWith("/api/")) {
        return send(res, 401, "application/json", JSON.stringify({ error: "password required" }));
      }
      return send(res, 200, "text/html; charset=utf-8", LOGIN_PAGE());
    }

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      return send(res, 200, "text/html; charset=utf-8", PAGE);
    }
    if (req.method === "GET" && path === "/api/state") {
      return send(res, 200, "application/json", JSON.stringify(await state()));
    }
    if (req.method === "POST" && path === "/api/start") {
      return send(res, 200, "application/json", JSON.stringify(await start(await readJson(req))));
    }
    if (req.method === "POST" && path === "/api/vanish") {
      return send(res, 200, "application/json", JSON.stringify(await vanish()));
    }
    send(res, 404, "text/plain", "not found");
  } catch (e) {
    send(res, 400, "application/json", JSON.stringify({ error: e.message }));
  }
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === "IPv4" && !net.internal) out.push(net.address);
    }
  }
  return out;
}

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("─".repeat(72));
  console.log("  DEMO — LOCAL CHAIN ONLY (chain id 31337). Fake money.");
  console.log("  Vanish admin panel is running.");
  console.log(`  Open: http://${HOST === "0.0.0.0" ? "127.0.0.1" : HOST}:${PORT}`);
  if (HOST === "0.0.0.0") {
    for (const ip of lanAddresses()) console.log(`  Phone: http://${ip}:${PORT}`);
    console.log("  Warning: anyone on this Wi-Fi who knows the password can open the panel.");
  }
  console.log(`  Password: ${PASSWORD}`);
  console.log(`  Owner: ${ownerAddr}`);
  console.log("  Ctrl+C stops the panel. The chain node keeps running.");
  console.log("─".repeat(72));
  console.log("");
});
