#!/usr/bin/env node
// format.mjs のテスト。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { test } from "node:test";
import { charWidth, fit, staffWhere } from "./format.mjs";

test("staffWhere: 置き場所はタブ名を出さず、2 つ目のタブだけ「2・」を付ける", () => {
  assert.equal(staffWhere({ name: "staff-1", agent: "ccy", model: "claude-opus-5-5", effort: "既定" }), "[左上] ccy · claude-opus-5-5 · 既定");
  assert.equal(staffWhere({ name: "staff-3", agent: "agy", model: "Gemini Neon", effort: "high" }), "[左下] agy · Gemini Neon · high");
  assert.equal(staffWhere({ name: "staff-4" }).startsWith("[右下] "), true);
  assert.equal(staffWhere({ name: "staff-5" }).startsWith("[2・左上] "), true);
  assert.equal(staffWhere({ name: "staff-8" }).startsWith("[2・右下] "), true);
  assert.doesNotMatch(staffWhere({ name: "staff-2", tab: "staff" }), /staff/);
});

test("staffWhere: エージェント・モデル・effort が分からなければ「?」", () => {
  assert.equal(staffWhere({ name: "staff-2" }), "[右上] ? · ? · ?");
  assert.equal(staffWhere({ name: "staff-2", agent: "ccy" }), "[右上] ccy · ? · ?");
  assert.equal(staffWhere({ name: "x" }), "[?] ? · ? · ?");
});

test("charWidth: 全角は 2、半角は 1、制御文字は 0", () => {
  assert.equal(charWidth("あ".codePointAt(0)), 2);
  assert.equal(charWidth("a".codePointAt(0)), 1);
  assert.equal(charWidth(0x1b), 0);
});

test("fit: 幅を超える分を … で切り、色とリンクの列は幅に数えない", () => {
  assert.equal(fit("abc", 10), "abc");
  assert.equal(fit("あいうえお", 6), "あい…\x1b]8;;\x1b\\\x1b[0m");
  assert.equal(fit("\x1b[2mab\x1b[0m", 10), "\x1b[2mab\x1b[0m");
  const link = "\x1b]8;;https://x\x1b\\#1\x1b]8;;\x1b\\";
  assert.equal(fit(link, 10), link);
});
