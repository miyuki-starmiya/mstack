#!/usr/bin/env node
// restart-user-input.mjs のテスト。rex は、user-input のペインを真似る偽物に差し替える（端末も Rex も要らない）。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { test } from "node:test";
import { restart } from "./restart-user-input.mjs";

// fg: 前面のプロセス。line: 画面の最後の行。ctrlDToQuit: 中継が終わるまでに要る Ctrl+D の回数（Esc を持ち越した古い中継は 2）
function fakeRex({ fg = "node", line = ">", ctrlDToQuit = 1, starts = true } = {}) {
  const pane = { fg, screen: `案内\n${line}`, ctrlD: 0 };
  const sent = [];
  const rex = (...a) => {
    const [cmd] = a;
    if (cmd === "whoami") return JSON.stringify({ session_id: "s" });
    if (cmd === "block") {
      return JSON.stringify({
        blocks: [
          { block_id: "C", label: "chief", window_id: "W" },
          { block_id: "U", label: "user-input", window_id: "W" },
          { block_id: "X", label: "user-input", window_id: "other" },
        ],
      });
    }
    if (cmd === "api") return JSON.stringify({ foreground: { name: pane.fg } });
    if (cmd === "capture") return pane.screen;
    assert.equal(a[2], "U", "user-input のペインにだけ送る");
    if (cmd === "send-key") {
      sent.push(a[3]);
      if (a[3] === "ctrl+d" && pane.fg === "node" && ++pane.ctrlD >= ctrlDToQuit) Object.assign(pane, { fg: "zsh", screen: "$ " });
      if (a[3] === "enter" && pane.fg === "zsh" && starts) Object.assign(pane, { fg: "node", screen: "chief への入力をどうぞ（…）\n>" });
      return "";
    }
    if (cmd === "send") {
      sent.push(a[3]);
      return "";
    }
    throw new Error(`偽の rex が知らない呼び方: ${a.join(" ")}`);
  };
  return { rex, pane, sent };
}
const go = (f, opts = {}) => {
  const out = [];
  const code = restart({ reportDir: "/r", relay: "/p/user-input.mjs", ...opts }, { rex: f.rex, sleep: () => {}, log: (s) => out.push(s), error: (s) => out.push(s) });
  return { code, out };
};

test("空の入力なら Ctrl+D で終わらせ、シェルに戻ってから同じ chief 宛てで起動する", () => {
  const f = fakeRex();
  const { code } = go(f);
  assert.equal(code, 0);
  assert.deepEqual(f.sent, ["ctrl+d", "clear; REPORT_DIR='/r' CHIEF='C' node '/p/user-input.mjs'", "enter"]);
});

test("打ちかけがあれば、何も送らずに 1 で止まる", () => {
  const f = fakeRex({ line: "> 打ちかけ" });
  const { code, out } = go(f);
  assert.equal(code, 1);
  assert.deepEqual(f.sent, []);
  assert.match(out.at(-1), /打ちかけの入力がある/);
});

test("Ctrl+C は送らない。Esc を持ち越した古い中継には、Ctrl+D をもう 1 回だけ送る", () => {
  const f = fakeRex({ ctrlDToQuit: 2 });
  assert.equal(go(f).code, 0);
  assert.deepEqual(f.sent.slice(0, 2), ["ctrl+d", "ctrl+d"]);
  assert.ok(!f.sent.includes("ctrl+c"));
});

test("Ctrl+D で終わらなければ、起動のコマンドを打たずに 1 で止まる", () => {
  const f = fakeRex({ ctrlDToQuit: 99 });
  const { code, out } = go(f);
  assert.equal(code, 1);
  assert.deepEqual(f.sent, ["ctrl+d", "ctrl+d"]);
  assert.match(out.at(-1), /Ctrl\+D で中継が終わらない/);
});

test("シェルにいれば、そのまま起動する", () => {
  const f = fakeRex({ fg: "zsh", line: "$" });
  assert.equal(go(f).code, 0);
  assert.equal(f.sent[0].startsWith("clear; "), true);
});

test("起動の案内が出なければ 1 を返す", () => {
  const f = fakeRex({ starts: false });
  const { code, out } = go(f);
  assert.equal(code, 1);
  assert.match(out.join("\n"), /起動できたか確かめられない/);
});

test("ペインが見つからなければ 1", () => {
  const f = fakeRex();
  assert.equal(go(f, { chief: "nope" }).code, 1);
});
