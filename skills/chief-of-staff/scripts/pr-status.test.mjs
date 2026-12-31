#!/usr/bin/env node
// pr-status.mjs のテスト。gh は偽物（fake-gh.mjs）に差し替え、スクリプトを子プロセスで動かす。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { fakeGh } from "./fake-gh.mjs";

const script = join(import.meta.dirname, "pr-status.mjs");
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { ...process.env, ...env } });

test("PR ごとに 1 行、タブ区切りで状態と印を出す", () => {
  const gh = fakeGh({
    "pr view https://github.com/o/r/pull/1": { number: 1, state: "MERGED", baseRefName: "main", body: "" },
    "pr view https://github.com/o/r/pull/2": { number: 2, state: "OPEN", baseRefName: "main", mergeable: "UNKNOWN", reviewDecision: "APPROVED", body: "Refs #7" },
    "repo view o/r": { defaultBranchRef: { name: "main" } },
  });
  const r = run(["https://github.com/o/r/pull/1", "https://github.com/o/r/pull/2"], { PATH: gh.path });
  assert.equal(r.status, 0);
  const [a, b] = r.stdout.trimEnd().split("\n").map((l) => l.split("\t"));
  assert.deepEqual(a, ["https://github.com/o/r/pull/1", "マージ済み"]);
  assert.equal(b[1], "承認済み");
  assert.match(b.join("\t"), /衝突: 判定中/);
  assert.match(b.join("\t"), /Closes なし/);
});

test("URL が無ければ使い方を出して 2", () => {
  const r = run([]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /使い方/);
});
