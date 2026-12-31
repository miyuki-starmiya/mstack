#!/usr/bin/env node
// status-pane.mjs のテスト。一時ディレクトリの status.json を描かせ、最初の描画を読む。gh は偽物（fake-gh.mjs、どの呼び出しも失敗）。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fakeGh } from "./fake-gh.mjs";

const script = join(import.meta.dirname, "status-pane.mjs");

test("staff の行に、置き場所とエージェント・モデル・effort を出し、未読の報告を添える", async () => {
  const dir = mkdtempSync(join(tmpdir(), "status-pane-"));
  writeFileSync(
    join(dir, "status.json"),
    JSON.stringify({
      updated_at: "12:00:00",
      staff: [
        { name: "staff-1", tab: "staff", agent: "ccy", model: "claude-opus-5-5", effort: "既定", state: "作業中", task: "a" },
        { name: "staff-6", tab: "staff-extra", agent: "agy", state: "質問中", task: "b" },
      ],
      prs: [],
      user_tasks: [],
      repos: [],
    }),
  );
  writeFileSync(join(dir, "staff-6.question.md"), "x");
  const child = spawn(process.execPath, [script], { env: { ...process.env, REPORT_DIR: dir, NO_COLOR: "1", PATH: fakeGh().path } });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  await new Promise((r) => setTimeout(r, 1500));
  child.kill();
  const text = out.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
  assert.match(text, /staff-1 {2}作業中 {2}\[左上\] ccy · claude-opus-5-5 · 既定/);
  assert.match(text, /staff-6 {2}質問中 {2}質問が未読 {2}\[2・右上\] agy · \? · \?/);
  assert.doesNotMatch(text, /\[staff/);
});
