#!/usr/bin/env node
// format.mjs のテスト。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { test } from "node:test";
import { charWidth, fit, staffAgent } from "./format.mjs";

test("staffAgent: エージェント・モデル・effort を出し、置き場所とタブ名は出さない", () => {
  assert.equal(staffAgent({ name: "staff-1", agent: "ccy", model: "claude-opus-5-5", effort: "既定" }), "ccy · claude-opus-5-5 · 既定");
  assert.equal(staffAgent({ name: "staff-7", tab: "staff-extra", agent: "agy", model: "Gemini Neon", effort: "high" }), "agy · Gemini Neon · high");
  assert.doesNotMatch(staffAgent({ name: "staff-5", tab: "staff-extra" }), /左|右|staff/);
});

test("staffAgent: 分からなければ「?」", () => {
  assert.equal(staffAgent({ name: "staff-2" }), "? · ? · ?");
  assert.equal(staffAgent({ name: "staff-2", agent: "ccy" }), "ccy · ? · ?");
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
