#!/usr/bin/env node
// wait-reports.mjs のテスト。一時ディレクトリを REPORT_DIR にして、子プロセスで動かす。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const script = join(import.meta.dirname, "wait-reports.mjs");

test("question・done・pr が現れたら、名前を出して終わる。user-input のメッセージは見ない", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wait-reports-"));
  writeFileSync(join(dir, "user-input.1.msg.md"), "x");
  const child = spawn(process.execPath, [script], { env: { ...process.env, REPORT_DIR: dir, WAIT_INTERVAL: "0.05" } });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(child.exitCode, null, "まだ待っている");
  writeFileSync(join(dir, "staff-2.done.md"), "x");
  writeFileSync(join(dir, "staff-1.question.md"), "x");
  const code = await new Promise((r) => child.on("exit", r));
  assert.equal(code, 0);
  assert.equal(out, "staff-1.question.md\nstaff-2.done.md\n");
});

test("REPORT_DIR が無ければ 1", () => {
  const env = { ...process.env };
  delete env.REPORT_DIR;
  assert.equal(spawnSync(process.execPath, [script], { env }).status, 1);
});
