#!/usr/bin/env node
// Rex の viewer タブ（ラベル viewer）に、ユーザーに見せるファイルを開く。chief がユーザーにファイルを読ませるときに使う。
// 使い方:
//   node viewer.mjs show <ファイル> [--line <行>]   左のペインに bat で開く（--line で、その行を目立たせてそこから出す）
//   node viewer.mjs edit <ファイル>                 右のペインに nvim で開く（ユーザーが編集するファイル）
//
// タブのラベルは VIEWER_LABEL（既定 viewer。試すときに別のタブを使うため）。
// viewer タブが無ければ、左右 2 つのペインで作る（フォーカスは移さない）。ペインの左右は、タブの layout の位置で決める。
// 開く前に、ペインの前面のプロセスを Rex の API（com.superlogical.terminal.process）で読む。
//   show: bat・less などのページャーが開いていれば q で閉じ、シェルに戻ったのを確かめてから bat を打つ。
//   edit: nvim が開いていれば Esc のあと :e <ファイル> で開き直す（nvim は既定で、保存していない変更をバッファに残したまま切り替える。'hidden' を切っていれば断る。どちらでも変更は失われない）。
// 画面の見た目で判断しない（シェルに q が残ると、次のコマンドが qbat になって失敗するため）。シェルに打ちかけの文字があれば Ctrl+U で消してから打つ。
// 最後に、前面のプロセスと画面を読み直して、開けたかを確かめる。開けたら「開いた: …」を出して 0、開けなければ理由を出して 1。
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";

const [mode, fileArg, ...rest] = process.argv.slice(2);
const lineAt = rest.indexOf("--line");
const line = lineAt >= 0 ? Number(rest[lineAt + 1]) : null;
if (!["show", "edit"].includes(mode) || !fileArg || (lineAt >= 0 && !(line > 0))) {
  console.error("使い方: node viewer.mjs show <ファイル> [--line <行>] / node viewer.mjs edit <ファイル>");
  process.exit(2);
}
const file = resolve(fileArg);
if (!existsSync(file)) {
  console.error(`ファイルが無い: ${file}`);
  process.exit(1);
}

const rex = (...a) => execFileSync("rex", a, { encoding: "utf8" });
const json = (...a) => JSON.parse(rex(...a, "--json"));
const sleep = (s) => execFileSync("sleep", [String(s)]);
const quote = (s) => `'${s.replaceAll("'", "'\\''")}'`;

const label = process.env.VIEWER_LABEL || "viewer";
const session = json("whoami").session_id;
const SHELLS = new Set(["zsh", "bash", "fish", "sh", "dash", "nu"]);
const PAGERS = new Set(["bat", "less", "more", "most", "man"]);
const VIMS = new Set(["nvim", "vim", "vi"]);
function foreground(block) {
  const out = rex("api", "call", "-s", session, "com.superlogical.terminal.process", JSON.stringify({ block_id: block }));
  const fg = JSON.parse(out).foreground;
  return (fg?.name ?? fg?.argv0 ?? "").replace(/^-/, "");
}
// 前面のプロセスが want に入るまで待つ（最大 sec 秒）
function waitFor(block, want, sec = 3) {
  for (let i = 0; i < sec * 5; i++) {
    const name = foreground(block);
    if (want(name)) return name;
    sleep(0.2);
  }
  return foreground(block);
}

// viewer タブの左右の block。無ければ作る
function layoutBlocks(node, out = []) {
  if (node.block_id) out.push({ id: node.block_id, x: node.rect[0], y: node.rect[1] });
  else if (node.split) {
    layoutBlocks(node.split.before, out);
    layoutBlocks(node.split.after, out);
  }
  return out;
}
function viewerPanes() {
  let win = json("window", "ls").windows.find((w) => w.label === label);
  if (!win) {
    rex("window", "new", label, "--focus=false", "-c", process.cwd(), "--json");
    win = json("window", "ls").windows.find((w) => w.label === label);
  }
  if (!win) throw new Error("viewer タブを作れなかった");
  let blocks = layoutBlocks(win.layers.find((l) => l.kind === "tiled").layout);
  if (blocks.length === 1) {
    rex("split", "-b", blocks[0].id, "--split=right", "--ratio", "50", "--focus=false", "-c", process.cwd(), "--json");
    win = json("window", "ls").windows.find((w) => w.window_id === win.window_id);
    blocks = layoutBlocks(win.layers.find((l) => l.kind === "tiled").layout);
  }
  // 左は x がいちばん小さいものの上の段、右は x がいちばん大きいものの上の段
  const top = (xs) => xs.sort((a, b) => a.y - b.y)[0];
  const minX = Math.min(...blocks.map((b) => b.x));
  const maxX = Math.max(...blocks.map((b) => b.x));
  return { left: top(blocks.filter((b) => b.x === minX)).id, right: top(blocks.filter((b) => b.x === maxX)).id };
}

function typeLine(block, text) {
  rex("send-key", "-b", block, "ctrl+u");
  rex("send", "-b", block, text);
  rex("send-key", "-b", block, "enter");
}

const { left, right } = viewerPanes();
const block = mode === "show" ? left : right;
const side = mode === "show" ? "左" : "右";
let fg = foreground(block);

if (PAGERS.has(fg)) {
  rex("send-key", "-b", block, "q");
  fg = waitFor(block, (n) => SHELLS.has(n));
}
if (mode === "edit" && VIMS.has(fg)) {
  rex("send-key", "-b", block, "escape");
  rex("send", "-b", block, `:e ${file.replaceAll(" ", "\\ ")}`);
  rex("send-key", "-b", block, "enter");
} else if (SHELLS.has(fg)) {
  const cmd =
    mode === "edit"
      ? `nvim ${quote(file)}`
      : line
        ? `bat -H ${line} --pager ${quote(`less -R +${line}g`)} ${quote(file)}`
        : `bat ${quote(file)}`;
  typeLine(block, cmd);
} else {
  console.error(`viewer の${side}のペインで ${fg || "（読めない）"} が動いている。シェルに戻してから流し直す（${block}）`);
  process.exit(1);
}

// 開けたかを確かめる。edit は nvim が前面にいて画面にファイル名が出ていること。
// show は、ページャー（長いファイル）が前面にいるか、シェルに戻っていて bat の見出しにファイル名が出ていること（短いファイルはページャーを使わない）
sleep(0.8);
const now = mode === "edit" ? waitFor(block, (n) => VIMS.has(n)) : foreground(block);
let screen = rex("capture", "-b", block, "--trim");
// nvim が起動の知らせ（プラグインなど）で止まっていれば、Enter で先に進める
if (mode === "edit" && /Press ENTER/.test(screen)) {
  rex("send-key", "-b", block, "enter");
  sleep(0.5);
  screen = rex("capture", "-b", block, "--trim");
}
// 画面にファイル名が出ているか。--line で途中から出したときは見出しが見えないので、その行の番号（bat の「<行> │」）で見る
const shown = screen.includes(basename(file)) || (line !== null && new RegExp(`(^|\\s)${line}\\s+│`, "m").test(screen));
const ok = mode === "edit" ? VIMS.has(now) && shown : (PAGERS.has(now) || SHELLS.has(now)) && shown;
if (!ok) {
  console.error(`開けたか確かめられない: viewer の${side}のペイン（${block}）。前面: ${now || "（読めない）"}。画面の末尾:`);
  console.error(screen.trimEnd().split("\n").slice(-5).join("\n"));
  process.exit(1);
}
console.log(`開いた: ${file} を viewer タブの${side}のペイン（${mode === "edit" ? "nvim" : "bat"}、${block}）${line ? `の ${line} 行目` : ""}`);
