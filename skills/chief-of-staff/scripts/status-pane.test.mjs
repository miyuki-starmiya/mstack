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

test("staff の行にエージェント・モデル・effort を出し（置き場所は出さない）、staff が積んでいる PR は作業中と出す", async () => {
  const dir = mkdtempSync(join(tmpdir(), "status-pane-"));
  writeFileSync(
    join(dir, "status.json"),
    JSON.stringify({
      updated_at: "12:00:00",
      staff: [
        { name: "staff-1", tab: "staff", agent: "ccy", model: "claude-opus-5-5", effort: "既定", state: "作業中", task: "a" },
        { name: "staff-6", tab: "staff-extra", agent: "agy", state: "質問中", task: "b" },
        { name: "staff-2", agent: "ccy", state: "作業中", task: "c", pr: "https://github.com/o/r/pull/25" },
      ],
      prs: [
        { url: "https://github.com/o/r/pull/25", staff: "staff-2", unit: "u25" },
        { url: "https://github.com/o/r/pull/26", staff: "staff-1", unit: "u26" },
      ],
      user_tasks: [],
      repos: [],
    }),
  );
  writeFileSync(join(dir, "staff-6.question.md"), "x");
  const child = spawn(process.execPath, [script], { env: { ...process.env, REPORT_DIR: dir, NO_COLOR: "1", PATH: fakeGh({
    "pr view https://github.com/o/r/pull/25": { number: 25, state: "OPEN", baseRefName: "main", mergeable: "MERGEABLE", reviewDecision: "", body: "" },
    "pr view https://github.com/o/r/pull/26": { number: 26, state: "OPEN", baseRefName: "main", mergeable: "MERGEABLE", reviewDecision: "", body: "" },
    "repo view o/r": { defaultBranchRef: { name: "main" } },
  }).path } });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  await new Promise((r) => setTimeout(r, 1500));
  child.kill();
  const text = out.replace(/\x1b\]8;;[^\x1b]*\x1b\\/g, "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""); // リンクと色の列を外す
  assert.match(text, /staff-1 {2}作業中 {2}ccy · claude-opus-5-5 · 既定/);
  assert.match(text, /staff-6 {2}質問中 {2}質問が未読 {2}agy · \? · \?/);
  assert.doesNotMatch(text, /\[(staff|左|右|2・)/); // 置き場所とタブ名は出さない（ペインの名前で分かる）
  // staff が積んでいる PR は、GitHub がレビュー待ちでも作業中と出す（報告の表と同じ決まり。rules.mjs）
  assert.match(text, /#25 {2}作業中（staff-2）/);
  assert.match(text, /#26 {2}レビュー待ち/);
});
