#!/usr/bin/env node
// viewer.mjs のテスト。rex は、viewer タブの左右 2 つのペインを真似る偽物に差し替える（端末も Rex も要らない）。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { loadState, placeShow, run } from "./viewer.mjs";

// 偽の rex。ペインごとに前面のプロセス（fg）と画面（screen）を持ち、打たれたコマンドで変える
function fakeRex({ withTab = true } = {}) {
  const panes = withTab ? { L: { fg: "zsh", screen: "$ " }, R: { fg: "zsh", screen: "$ " } } : {};
  const calls = [];
  const layout = () => {
    const ids = Object.keys(panes);
    if (ids.length === 1) return { block_id: ids[0], rect: [0, 0, 1, 1] };
    return { split: { before: { block_id: "L", rect: [0, 0, 0.5, 1] }, after: { block_id: "R", rect: [0.5, 0, 0.5, 1] } } };
  };
  const rex = (...a) => {
    calls.push(a);
    const [cmd, sub] = a;
    if (cmd === "whoami") return JSON.stringify({ session_id: "s" });
    if (cmd === "window" && sub === "ls") {
      const windows = Object.keys(panes).length ? [{ label: "viewer", layers: [{ kind: "tiled", layout: layout() }] }] : [];
      return JSON.stringify({ windows });
    }
    if (cmd === "window" && sub === "new") {
      panes.L = { fg: "zsh", screen: "$ " };
      return "{}";
    }
    if (cmd === "split") {
      panes.R = { fg: "zsh", screen: "$ " };
      return "{}";
    }
    if (cmd === "api") return JSON.stringify({ foreground: { name: panes[JSON.parse(a[5]).block_id].fg } });
    const p = panes[a[2]];
    if (cmd === "capture") return p.screen;
    if (cmd === "send-key") {
      if (a[3] === "q" && p.fg === "bat") p.fg = "zsh";
      return "";
    }
    if (cmd === "send") {
      const text = a[3];
      const name = /([^/' ]+)'?$/.exec(text)?.[1] ?? "";
      if (/^:tab (sview|drop) /.test(text)) p.screen = `nvim ${name}`;
      else if (text.startsWith("nvim ")) Object.assign(p, { fg: "nvim", screen: `nvim ${name}` });
      else if (text.startsWith("bat ")) Object.assign(p, { fg: "bat", screen: `File: ${name}\n:` });
      return "";
    }
    throw new Error(`偽の rex が知らない呼び方: ${a.join(" ")}`);
  };
  return { rex, panes, calls, sent: (block) => calls.filter((c) => c[0] === "send" && c[2] === block).map((c) => c[3]) };
}

let dir;
let stateFile;
let out;
const files = {};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "viewer-test-"));
  stateFile = join(dir, "viewer.json");
  out = [];
  for (const n of ["a.md", "b.md", "c.md", "d.md", "e.md"]) {
    files[n] = join(dir, n);
    writeFileSync(files[n], `${n}\n`);
  }
});
const go = (fake, ...argv) => run(argv, { rex: fake.rex, sleep: () => {}, stateFile, cwd: dir, log: (s) => out.push(s), error: (s) => out.push(s) });

test("viewer タブが無ければ、左右 2 つのペインで作ってから左に bat で開く", () => {
  const f = fakeRex({ withTab: false });
  assert.equal(go(f, "show", files["a.md"]), 0);
  assert.deepEqual(Object.keys(f.panes), ["L", "R"]);
  assert.deepEqual(f.sent("L"), [`bat '${files["a.md"]}'`]);
  assert.match(out.at(-1), /左のペイン（bat/);
});

test("見終えていない左は上書きせず右に、両方まだなら待ちの列に入れる", () => {
  const f = fakeRex();
  go(f, "show", files["a.md"]);
  go(f, "show", files["b.md"]);
  assert.equal(go(f, "show", files["c.md"]), 0);
  assert.deepEqual(f.sent("L"), [`bat '${files["a.md"]}'`]);
  assert.deepEqual(f.sent("R"), [`bat '${files["b.md"]}'`]);
  const st = loadState(stateFile);
  assert.equal(st.panes.left.file, files["a.md"]);
  assert.equal(st.panes.right.file, files["b.md"]);
  assert.deepEqual(st.queue.map((q) => q.file), [files["c.md"]]);
  assert.match(out.at(-1), /待ちの列に入れた（1 番目）/);
});

test("seen で見終えたペインに、列の先頭を開く。bat が開いていれば q でシェルに戻してから打つ", () => {
  const f = fakeRex();
  for (const n of ["a.md", "b.md", "c.md", "d.md"]) go(f, "show", files[n]);
  assert.equal(go(f, "seen", "left"), 0);
  assert.ok(f.calls.some((c) => c[0] === "send-key" && c[2] === "L" && c[3] === "q"));
  assert.deepEqual(f.sent("L"), [`bat '${files["a.md"]}'`, `bat '${files["c.md"]}'`]);
  assert.deepEqual(loadState(stateFile).queue.map((q) => q.file), [files["d.md"]]);
  go(f, "seen", "right");
  assert.equal(f.sent("R").at(-1), `bat '${files["d.md"]}'`);
  go(f, "seen", "left");
  assert.match(out.at(-1), /待ちは無い/);
});

test("見終えたペインには、次の show をそのまま開く", () => {
  const f = fakeRex();
  go(f, "show", files["a.md"]);
  go(f, "seen", "left");
  go(f, "show", files["b.md"]);
  assert.deepEqual(f.sent("L"), [`bat '${files["a.md"]}'`, `bat '${files["b.md"]}'`]);
  assert.equal(f.sent("R").length, 0);
});

test("右で nvim を編集中なら、読ませるファイルは nvim の新しいタブに読み取り専用で開く", () => {
  const f = fakeRex();
  go(f, "edit", files["a.md"]);
  assert.deepEqual(f.sent("R"), [`nvim '${files["a.md"]}'`]);
  go(f, "show", files["b.md"]); // 左
  go(f, "show", files["c.md"], "--line", "3"); // 左がまだなので右の nvim に
  assert.equal(f.sent("R").at(-1), `:tab sview +3 ${files["c.md"]}`);
  assert.equal(loadState(stateFile).queue.length, 0);
});

test("右がまだ見終えていない bat なら、edit も上書きせずに列に入れ、seen right で開く", () => {
  const f = fakeRex();
  go(f, "show", files["a.md"]);
  go(f, "show", files["b.md"]);
  go(f, "edit", files["c.md"]);
  assert.deepEqual(f.sent("R"), [`bat '${files["b.md"]}'`]);
  assert.equal(loadState(stateFile).queue[0].mode, "edit");
  go(f, "seen", "left"); // 編集の待ちは左には開かない
  assert.equal(f.sent("L").length, 1);
  go(f, "seen", "right");
  assert.equal(f.sent("R").at(-1), `nvim '${files["c.md"]}'`);
});

test("--line は bat -H とページャーの行の指定にする", () => {
  const f = fakeRex();
  go(f, "show", files["a.md"], "--line", "12");
  assert.deepEqual(f.sent("L"), [`bat -H 12 --pager 'less -R +12g' '${files["a.md"]}'`]);
  assert.equal(loadState(stateFile).panes.left.line, 12);
});

test("シェルでもページャーでも nvim でもないペインには打たず、1 で終える", () => {
  const f = fakeRex();
  f.panes.L.fg = "node";
  assert.equal(go(f, "show", files["a.md"]), 1);
  assert.equal(f.sent("L").length, 0);
  assert.match(out.at(-1), /node が動いている/);
});

test("ファイルが無ければ 1、使い方が違えば 2", () => {
  const f = fakeRex();
  assert.equal(go(f, "show", join(dir, "nope.md")), 1);
  assert.equal(go(f, "show"), 2);
  assert.equal(go(f, "seen", "middle"), 2);
});

test("status は、ペインごとの中身と見終えたか、待ちの列を出す", () => {
  const f = fakeRex();
  for (const n of ["a.md", "b.md", "c.md"]) go(f, "show", files[n]);
  out = [];
  go(f, "status");
  assert.match(out[0], /^左: .*a\.md（読む、まだ）/);
  assert.match(out[1], /^右: .*b\.md/);
  assert.match(out[2], /^待ち: 1\. .*c\.md/);
  assert.ok(JSON.parse(readFileSync(stateFile, "utf8")));
});

test("placeShow: 左が空き → 左、左がまだで右が空き → 右、右が編集中の nvim → 右、両方まだ → 列", () => {
  const p = (left, right) => ({ panes: { left, right }, queue: [] });
  const unseen = { mode: "show", seen: false };
  assert.equal(placeShow(p(null, null), false), "left");
  assert.equal(placeShow(p({ ...unseen, seen: true }, unseen), false), "left");
  assert.equal(placeShow(p(unseen, null), false), "right");
  assert.equal(placeShow(p(unseen, { mode: "edit", seen: false }), true), "right");
  assert.equal(placeShow(p(unseen, { mode: "edit", seen: false }), false), "queue");
  assert.equal(placeShow(p(unseen, unseen), true), "queue");
});
