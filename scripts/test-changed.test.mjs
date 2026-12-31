#!/usr/bin/env node
// scripts/test-changed.mjs のテスト。ディレクトリとファイルの読み方は偽物に差し替える。
//   node --test scripts/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { testsFor } from "./test-changed.mjs";

const fs = {
  scripts: ["test-changed.mjs", "test-changed.test.mjs"],
  "skills/a/scripts": ["github.mjs", "github.test.mjs", "pr-status.mjs", "pr-status.test.mjs", "fake-gh.mjs", "viewer.test.mjs"],
};
const body = {
  "skills/a/scripts/github.test.mjs": 'import { x } from "./github.mjs"; import { fakeGh } from "./fake-gh.mjs";',
  "skills/a/scripts/pr-status.test.mjs": 'const script = join(dir, "pr-status.mjs"); import { fakeGh } from "./fake-gh.mjs";',
  "skills/a/scripts/viewer.test.mjs": 'import { run } from "./viewer.mjs";',
  "scripts/test-changed.test.mjs": 'import { testsFor } from "./test-changed.mjs";',
  "skills/a/scripts/pr-status.mjs": 'import { readPr } from "./github.mjs";',
};
const deps = { list: (d) => fs[d] ?? [], read: (f) => body[f] ?? "", exists: (f) => f in body && f.endsWith(".test.mjs") };

test("スクリプトを変えたら、その名前を中に書いているテストを流す", () => {
  // pr-status.mjs が github.mjs を import しているので、pr-status のテストも流す
  assert.deepEqual(testsFor(["skills/a/scripts/github.mjs"], deps), ["skills/a/scripts/github.test.mjs", "skills/a/scripts/pr-status.test.mjs"]);
  assert.deepEqual(testsFor(["skills/a/scripts/pr-status.mjs"], deps), ["skills/a/scripts/pr-status.test.mjs"]);
  assert.deepEqual(testsFor(["skills/a/scripts/fake-gh.mjs"], deps), ["skills/a/scripts/github.test.mjs", "skills/a/scripts/pr-status.test.mjs"]);
});

test("リポジトリの道具（scripts/）のスクリプトとテストも見る", () => {
  assert.deepEqual(testsFor(["scripts/test-changed.mjs"], deps), ["scripts/test-changed.test.mjs"]);
  assert.deepEqual(testsFor(["scripts/test-changed.test.mjs"], deps), ["scripts/test-changed.test.mjs"]);
});

test("テストを変えたらそのテストを、関係の無いファイルなら何も流さない", () => {
  assert.deepEqual(testsFor(["skills/a/scripts/viewer.test.mjs"], deps), ["skills/a/scripts/viewer.test.mjs"]);
  assert.deepEqual(testsFor(["skills/a/SKILL.md", "README.md", "skills/a/scripts/deleted.test.mjs"], deps), []);
});
