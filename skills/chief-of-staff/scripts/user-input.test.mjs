#!/usr/bin/env node
// user-input.mjs のキーの処理のテスト（端末も rex も要らない）。
//   node --test skills/chief-of-staff/scripts/
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { editor, onKeys, resetEditor } from "./user-input.mjs";

// 描き直しの出力は written に取っておき、端末には出さない。終えようとしたら（process.exit）、exited に残す
const write = process.stdout.write.bind(process.stdout);
const exit = process.exit;
let written = "";
let exited = null;
beforeEach(() => {
  resetEditor();
  written = "";
  exited = null;
});
const keys = (...ks) => {
  process.stdout.write = (s) => {
    written += s;
    return true;
  };
  process.exit = (code) => {
    exited = code ?? 0;
  };
  try {
    for (const k of ks) onKeys(k);
  } finally {
    process.stdout.write = write;
    process.exit = exit;
  }
  return editor();
};

test("空の入力で Backspace・Ctrl+H を押しても終えない", () => {
  assert.deepEqual(keys("\x7f", "\b", "\x7f"), { text: "", cur: 0 });
  assert.equal(exited, null);
  assert.doesNotMatch(written, /処理できません/);
});

test("行頭の Backspace は何も消さない（末尾の文字を消さない）", () => {
  assert.deepEqual(keys("ab", "\x01", "\x7f"), { text: "ab", cur: 0 });
});

test("空の入力で、消すキーと拡張キーの Backspace を押しても終えない", () => {
  const ks = ["\x1b[3~", "\x1b\x7f", "\x17", "\x15", "\x0b", "\x1bd", "\x1b[127u", "\x1b[127;3u", "\x1b[27;5;127~", "\x1b[27;1;8~"];
  assert.deepEqual(keys(...ks), { text: "", cur: 0 });
});

test("行末の Delete は何も消さない", () => {
  assert.deepEqual(keys("ab", "\x1b[3~"), { text: "ab", cur: 2 });
});

test("Ctrl+C は入力を消すだけで、空でも終えずに終え方を出す", () => {
  assert.deepEqual(keys("ab", "\x03"), { text: "", cur: 0 });
  assert.deepEqual(keys("\x03"), { text: "", cur: 0 });
  assert.match(written, /終えるときは Ctrl\+D/);
  assert.equal(exited, null);
});

test("Ctrl+D は、入力があれば後ろの 1 文字を消し、空なら終える", () => {
  assert.deepEqual(keys("ab", "\x01", "\x04"), { text: "b", cur: 0 });
  assert.equal(exited, null);
  resetEditor();
  keys("\x04");
  assert.equal(exited, 0);
});
