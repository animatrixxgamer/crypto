#!/usr/bin/env node
/**
 * detect.test.mjs — lock the scanner score of every sample contract.
 *
 *   npm run test:detect
 *
 * Each sample contract has a known score and a list of powers the scanner must
 * still find. If a rule changes, or a sample changes, these tests fail. They run
 * the real command, so the printed score is the score the reader will see.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DETECT = join("scam-lab", "detect.mjs");
const CONTRACTS = join("scam-lab", "contracts");

// The score is the sum of the weights: HIGH 30, MEDIUM 12, LOW 4, capped at 100.
const EXPECTED = [
  {
    file: join(CONTRACTS, "Honeypot.sol"),
    score: 100,
    mustFind: [
      "SELL-BLOCK",
      "SILENT-FALSE",
      "BLACKLIST",
      "UNLIMITED-MINT",
      "OWNER-SET-BALANCE",
      "SELFDESTRUCT",
      "IMPERSONATION",
      "MAX-TX",
      "WHITELIST",
    ],
  },
  {
    file: join(CONTRACTS, "PermissionTrapToken.sol"),
    score: 60,
    mustFind: ["PERMISSION-OVERRIDE", "IMPERSONATION"],
  },
  {
    file: join(CONTRACTS, "VanishingToken.sol"),
    score: 60,
    mustFind: ["OWNER-SET-BALANCE", "OWNER-BURN"],
  },
  {
    file: join("token", "MyFunToken.sol"),
    score: 30,
    mustFind: ["UNLIMITED-MINT"],
    mustNotFind: ["OWNER-SET-BALANCE", "OWNER-BURN", "SILENT-FALSE", "BLACKLIST"],
  },
];

function scan(file) {
  const run = spawnSync(process.execPath, [DETECT, file], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(run.error, undefined, `could not run the scanner: ${run.error?.message}`);
  assert.equal(run.status, 0, `the scanner exited with ${run.status}:\n${run.stderr}`);

  const scoreMatch = run.stdout.match(/score (\d+)\/100/);
  assert.ok(scoreMatch, `no score line in the output for ${file}:\n${run.stdout}`);
  const score = Number(scoreMatch[1]);

  const idList = [
    ...run.stdout.matchAll(/^\s+(?:HIGH|MEDIUM|LOW)\s+([A-Z][A-Z-]*)\s+\(\d+x\)/gm),
  ].map((m) => m[1]);
  const ids = new Set(idList);
  assert.equal(
    ids.size,
    idList.length,
    `the scanner printed the same finding twice for ${file}:\n${run.stdout}`
  );

  return { score, ids, out: run.stdout };
}

test("every sample contract has a score in this file", () => {
  const onDisk = readdirSync(join(ROOT, CONTRACTS))
    .filter((name) => name.endsWith(".sol"))
    .map((name) => join(CONTRACTS, name))
    .sort();
  const scored = EXPECTED.filter((e) => e.file.startsWith(CONTRACTS))
    .map((e) => e.file)
    .sort();
  assert.deepEqual(scored, onDisk, "a new sample contract needs a known score here");
});

for (const expected of EXPECTED) {
  test(`${expected.file} keeps score ${expected.score}`, () => {
    const { score, ids, out } = scan(expected.file);
    assert.equal(score, expected.score, `score changed for ${expected.file}:\n${out}`);
    for (const id of expected.mustFind) {
      assert.ok(ids.has(id), `${id} is no longer found in ${expected.file}:\n${out}`);
    }
    for (const id of expected.mustNotFind ?? []) {
      assert.ok(!ids.has(id), `${id} now fires on ${expected.file}:\n${out}`);
    }
  });
}
