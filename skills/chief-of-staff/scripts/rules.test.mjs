#!/usr/bin/env node
// rules.mjs のテスト。状況のペインと報告の表は、この決まりで「作業中」を出す。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { test } from "node:test";
import { busyWith, prUrl, workerOf } from "./rules.mjs";

const PR = "https://github.com/o/r/pull/25";
const status = {
  staff: [
    { name: "staff-1", state: "待機", pr: "https://github.com/o/r/pull/1" },
    { name: "staff-2", state: "作業中", pr: `${PR}/files` },
    { name: "staff-3", state: "質問中", pr: "https://github.com/o/r/pull/3" },
  ],
};

test("prUrl: /files や末尾を外してそろえる。PR でなければ null", () => {
  assert.equal(prUrl(`${PR}/files#diff-1`), PR);
  assert.equal(prUrl("https://github.com/o/r/issues/2"), null);
  assert.equal(prUrl(undefined), null);
});

test("workerOf: staff の pr がその PR で、作業中か質問中なら、その staff", () => {
  assert.equal(workerOf(status, PR)?.name, "staff-2");
  assert.equal(workerOf(status, "https://github.com/o/r/pull/3")?.name, "staff-3");
  assert.equal(workerOf(status, "https://github.com/o/r/pull/1"), undefined); // 待機中は作業中としない
  assert.equal(workerOf(status, "https://github.com/o/r/pull/9"), undefined);
  assert.equal(workerOf({}, PR), undefined);
});

test("busyWith: pr か見に行く所が作業中の PR ならその staff。質問は除く", () => {
  assert.equal(busyWith(status, { kind: "PR のレビュー・マージ", source: [`${PR}/files`] })?.name, "staff-2");
  assert.equal(busyWith(status, { kind: "判断事項", source: "~/a.md", pr: PR })?.name, "staff-2");
  assert.equal(busyWith(status, { kind: "質問", source: [PR] }), undefined);
  assert.equal(busyWith(status, { kind: "判断事項", source: ["~/a.md"] }), undefined);
});
