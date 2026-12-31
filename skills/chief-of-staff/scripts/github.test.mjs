#!/usr/bin/env node
// github.mjs のテスト。gh は偽物（fake-gh.mjs）に差し替える。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeGh } from "./fake-gh.mjs";
import { readPr, refsWithoutClosing, repoOfUrl, stateLabel } from "./github.mjs";

test("repoOfUrl: PR の URL から owner/repo を取る", () => {
  assert.equal(repoOfUrl("https://github.com/o/r/pull/12"), "o/r");
  assert.equal(repoOfUrl("https://github.com/o/r/issues/12"), null);
});

test("stateLabel: 状態の言葉", () => {
  assert.equal(stateLabel(null), "読めない");
  assert.equal(stateLabel({ state: "MERGED" }), "マージ済み");
  assert.equal(stateLabel({ state: "CLOSED" }), "閉じた");
  assert.equal(stateLabel({ state: "OPEN", isDraft: true }), "draft");
  assert.equal(stateLabel({ state: "OPEN", reviewDecision: "CHANGES_REQUESTED" }), "変更を求められた");
  assert.equal(stateLabel({ state: "OPEN", reviewDecision: "APPROVED" }), "承認済み");
  assert.equal(stateLabel({ state: "OPEN", reviewDecision: "" }), "レビュー待ち");
});

test("refsWithoutClosing: Refs だけで閉じるキーワードが無いときだけ true。コードとコメントの中は数えない", () => {
  assert.equal(refsWithoutClosing({ body: "Refs #3" }), true);
  assert.equal(refsWithoutClosing({ body: "Refs #3\nCloses #4" }), false);
  assert.equal(refsWithoutClosing({ body: "Refs https://github.com/o/r/issues/3\nFixes o/r#5" }), false);
  assert.equal(refsWithoutClosing({ body: "なし" }), false);
  assert.equal(refsWithoutClosing({ body: "Refs #3\n`Closes #4`" }), true);
  assert.equal(refsWithoutClosing({ body: "Refs #3\n<!-- Closes #4 -->" }), true);
});

test("readPr: 積んだ PR の下がマージ済みなら付け替え要、衝突と Refs だけを印にする", async () => {
  const gh = fakeGh({
    "pr view https://github.com/o/r/pull/2": { number: 2, state: "OPEN", baseRefName: "feat", mergeable: "CONFLICTING", body: "Refs #1" },
    "repo view o/r": { defaultBranchRef: { name: "main" } },
    "pr list -R o/r --head feat --state merged": [{ number: 1, url: "https://github.com/o/r/pull/1" }],
  });
  const saved = process.env.PATH;
  process.env.PATH = gh.path;
  try {
    const i = await readPr("https://github.com/o/r/pull/2");
    assert.equal(i.state, "レビュー待ち");
    assert.equal(i.base, "feat");
    assert.deepEqual(i.retarget, { number: 1, url: "https://github.com/o/r/pull/1", to: "main" });
    assert.equal(i.conflict, true);
    assert.equal(i.refsOnly, true);
    const gone = await readPr("https://github.com/o/r/pull/9");
    assert.equal(gone.state, "読めない");
  } finally {
    process.env.PATH = saved;
  }
});
