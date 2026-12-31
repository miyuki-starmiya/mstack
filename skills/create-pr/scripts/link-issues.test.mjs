#!/usr/bin/env node
// link-issues.mjs の、本文から閉じるキーワードを拾う所のテスト（gh は呼ばない）。
//   node --test 'skills/create-pr/scripts/*.test.mjs'
import assert from "node:assert/strict";
import test from "node:test";
import { closingRefs, normalizeRef, refsOnly } from "./link-issues.mjs";

const repo = "o/r";

test("同じリポジトリと別のリポジトリと URL を拾う", () => {
  const body = "Closes #1\nResolves other/repo#2\nfixes https://github.com/x/y/issues/3";
  assert.deepEqual(closingRefs(body, repo), ["o/r#1", "other/repo#2", "x/y#3"]);
});

test("Refs と、ただの番号は拾わない", () => {
  assert.deepEqual(closingRefs("Refs #4\n#5 を見た", repo), []);
});

test("HTML コメントとコードの中は拾わない", () => {
  const body = "<!-- closes #6 -->\n`Closes #7`\n```\nCloses #8\n```\nCloses #9";
  assert.deepEqual(closingRefs(body, repo), ["o/r#9"]);
});

test("1 行に並べた 2 本目には掛からず、重なりは 1 つにする", () => {
  assert.deepEqual(closingRefs("Closes #10, #11\nCloses #10", repo), ["o/r#10"]);
});

test("--expect の値を owner/repo#番号 にする", () => {
  assert.equal(normalizeRef("https://github.com/x/y/issues/3", repo), "x/y#3");
  assert.equal(normalizeRef("#4", repo), "o/r#4");
  assert.equal(normalizeRef("x/y#5", repo), "x/y#5");
  assert.equal(normalizeRef("https://github.com/x/y/pull/6", repo), null);
});

test("Refs の Issue を拾い、Closes でも指した Issue とコードの中は除く", () => {
  const body = "Refs #12\nRef other/repo#13\nRefs #14\nCloses #14\n`Refs #15`\nrefs https://github.com/x/y/issues/16";
  assert.deepEqual(refsOnly(body, repo), ["o/r#12", "other/repo#13", "x/y#16"]);
});
