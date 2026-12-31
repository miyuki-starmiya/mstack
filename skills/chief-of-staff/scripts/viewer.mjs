#!/usr/bin/env node
// Rex の viewer タブ（ラベル viewer）に、ユーザーに見せるファイルを開く。chief がユーザーにファイルを読ませるときに使う。
// 使い方（REPORT_DIR を付ける。ペインの中身と待ちの列を REPORT_DIR/viewer.json に持つ）:
//   node viewer.mjs show <ファイル> [--line <行>]   読ませる。左が空いていれば左に、左がまだ見終えていなければ右に、両方まだなら待ちの列に入れる
//   node viewer.mjs edit <ファイル>                 編集させる。右のペインに nvim で開く
//   node viewer.mjs seen <left|right>               ユーザーがそのペインを見終えた。待ちの列があれば、先頭をそのペインに開く
//   node viewer.mjs status                          ペインごとの中身と、見終えたか、待ちの列を出す
//
// 見終えていないペインは上書きしない（ユーザーがまだ読んでいるため）。見終えたかは、ユーザーが chief に伝え、chief が seen で書く。
// 読ませるファイルを右に開くとき、右で nvim が動いていれば、nvim の新しいタブに読み取り専用で開く（:tab sview）。編集中のバッファを閉じないため。
// タブのラベルは VIEWER_LABEL（既定 viewer。試すときに別のタブを使うため）。
// viewer タブが無ければ、左右 2 つのペインで作る（フォーカスは移さない）。ペインは 2 つまで。左右は、タブの layout の位置で決める。
// 開く前に、ペインの前面のプロセスを Rex の API（com.superlogical.terminal.process）で読む。画面の見た目で判断しない。
//   bat・less などのページャーが開いていれば q で閉じ、シェルに戻ったのを確かめてから打つ（シェルに q が残ると qbat になって失敗する）。
//   シェルに打ちかけの文字があれば Ctrl+U で消してから打つ。
// 最後に、前面のプロセスと画面を読み直して、開けたかを確かめる。開けたら「開いた: …」を出して 0、開けなければ理由を出して 1。
// rex と sleep は run() の引数で差し替えられる（viewer.test.mjs）。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SHELLS = new Set(["zsh", "bash", "fish", "sh", "dash", "nu"]);
const PAGERS = new Set(["bat", "less", "more", "most", "man"]);
const VIMS = new Set(["nvim", "vim", "vi"]);
const SIDE = { left: "左", right: "右" };
const quote = (s) => `'${s.replaceAll("'", "'\\''")}'`;
const vimPath = (s) => s.replace(/([ \\%#|"])/g, "\\$1");
const empty = () => ({ panes: { left: null, right: null }, queue: [] });

// 状態（ペインごとの中身と、待ちの列）。pane は { file, line, mode: "show" | "edit", seen }
export function loadState(file) {
  try {
    const s = JSON.parse(readFileSync(file, "utf8"));
    return { panes: { left: s.panes?.left ?? null, right: s.panes?.right ?? null }, queue: s.queue ?? [] };
  } catch {
    return empty();
  }
}
function saveState(file, state) {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
const free = (p) => !p || p.seen;

// show をどこに開くか。左が空いていれば左。左がまだなら、右が空いているか、右が編集中の nvim（新しいタブに開ける）なら右。どちらでもなければ列
export function placeShow(state, rightIsVim) {
  if (free(state.panes.left)) return "left";
  const r = state.panes.right;
  if (free(r) || (r.mode === "edit" && rightIsVim)) return "right";
  return "queue";
}

export function run(argv, { rex, sleep, stateFile, cwd = process.cwd(), log = console.log, error = console.error }) {
  const [mode, fileArg, ...rest] = argv;
  const usage = () => {
    error("使い方: node viewer.mjs show <ファイル> [--line <行>] / edit <ファイル> / seen <left|right> / status");
    return 2;
  };
  const state = loadState(stateFile);
  if (mode === "status") {
    for (const side of ["left", "right"]) {
      const p = state.panes[side];
      const what = p ? `${p.file}${p.line ? `:${p.line}` : ""}（${p.mode === "edit" ? "編集" : "読む"}、${p.seen ? "見終えた" : "まだ"}）` : "空き";
      log(`${SIDE[side]}: ${what}`);
    }
    log(`待ち: ${state.queue.length ? state.queue.map((q, i) => `${i + 1}. ${q.file}`).join(" / ") : "なし"}`);
    return 0;
  }

  const json = (...a) => JSON.parse(rex(...a, "--json"));
  const label = process.env.VIEWER_LABEL || "viewer";
  let session;
  const foreground = (block) => {
    session ??= json("whoami").session_id;
    const out = rex("api", "call", "-s", session, "com.superlogical.terminal.process", JSON.stringify({ block_id: block }));
    const fg = JSON.parse(out).foreground;
    return (fg?.name ?? fg?.argv0 ?? "").replace(/^-/, "");
  };
  const waitFor = (block, want, sec = 3) => {
    for (let i = 0; i < sec * 5; i++) {
      const name = foreground(block);
      if (want(name)) return name;
      sleep(0.2);
    }
    return foreground(block);
  };
  const layoutBlocks = (node, out = []) => {
    if (node.block_id) out.push({ id: node.block_id, x: node.rect[0], y: node.rect[1] });
    else if (node.split) {
      layoutBlocks(node.split.before, out);
      layoutBlocks(node.split.after, out);
    }
    return out;
  };
  let blocks;
  const viewerPanes = () => {
    if (blocks) return blocks;
    const find = () => json("window", "ls").windows.find((w) => w.label === label);
    let win = find();
    if (!win) {
      rex("window", "new", label, "--focus=false", "-c", cwd, "--json");
      win = find();
    }
    if (!win) throw new Error("viewer タブを作れなかった");
    const tiled = () => layoutBlocks(win.layers.find((l) => l.kind === "tiled").layout);
    let bs = tiled();
    if (bs.length === 1) {
      rex("split", "-b", bs[0].id, "--split=right", "--ratio", "50", "--focus=false", "-c", cwd, "--json");
      win = find();
      bs = tiled();
    }
    const top = (xs) => xs.sort((a, b) => a.y - b.y)[0];
    const minX = Math.min(...bs.map((b) => b.x));
    const maxX = Math.max(...bs.map((b) => b.x));
    blocks = { left: top(bs.filter((b) => b.x === minX)).id, right: top(bs.filter((b) => b.x === maxX)).id };
    return blocks;
  };
  const typeLine = (block, text) => {
    rex("send-key", "-b", block, "ctrl+u");
    rex("send", "-b", block, text);
    rex("send-key", "-b", block, "enter");
  };
  const vimCommand = (block, cmd) => {
    rex("send-key", "-b", block, "escape");
    rex("send", "-b", block, cmd);
    rex("send-key", "-b", block, "enter");
  };

  const open = (side, path, at, how) => {
    const block = viewerPanes()[side];
    let fg = foreground(block);
    if (PAGERS.has(fg)) {
      rex("send-key", "-b", block, "q");
      fg = waitFor(block, (n) => SHELLS.has(n));
    }
    let tool;
    if (VIMS.has(fg)) {
      // 読ませるものは新しいタブに読み取り専用で、編集させるものは新しいタブに。どちらも開いているバッファを閉じない
      vimCommand(block, how === "edit" ? `:tab drop ${vimPath(path)}` : `:tab sview ${at ? `+${at} ` : ""}${vimPath(path)}`);
      tool = "nvim";
    } else if (SHELLS.has(fg)) {
      if (how === "edit") {
        typeLine(block, `nvim ${quote(path)}`);
        tool = "nvim";
      } else {
        typeLine(block, at ? `bat -H ${at} --pager ${quote(`less -R +${at}g`)} ${quote(path)}` : `bat ${quote(path)}`);
        tool = "bat";
      }
    } else {
      error(`viewer の${SIDE[side]}のペインで ${fg || "（読めない）"} が動いている。シェルに戻してから流し直す（${block}）`);
      return 1;
    }
    sleep(0.8);
    const now = tool === "nvim" ? waitFor(block, (n) => VIMS.has(n)) : foreground(block);
    let screen = rex("capture", "-b", block, "--trim");
    if (tool === "nvim" && /Press ENTER/.test(screen)) {
      rex("send-key", "-b", block, "enter");
      sleep(0.5);
      screen = rex("capture", "-b", block, "--trim");
    }
    // ファイル名か、--line で途中から出したときは、その行の番号（bat の「<行> │」）
    const shown = screen.includes(basename(path)) || (at !== null && new RegExp(`(^|\\s)${at}\\s+│`, "m").test(screen));
    const ok = tool === "nvim" ? VIMS.has(now) && shown : (PAGERS.has(now) || SHELLS.has(now)) && shown;
    if (!ok) {
      error(`開けたか確かめられない: viewer の${SIDE[side]}のペイン（${block}）。前面: ${now || "（読めない）"}。画面の末尾:`);
      error(screen.trimEnd().split("\n").slice(-5).join("\n"));
      return 1;
    }
    state.panes[side] = { file: path, line: at, mode: how, seen: false };
    saveState(stateFile, state);
    log(`開いた: ${path} を viewer タブの${SIDE[side]}のペイン（${tool}、${block}）${at ? `の ${at} 行目` : ""}`);
    return 0;
  };
  const enqueue = (item, why) => {
    state.queue.push(item);
    saveState(stateFile, state);
    log(`待ちの列に入れた（${state.queue.length} 番目）: ${item.file}。${why}`);
    return 0;
  };

  if (mode === "seen") {
    if (!(fileArg in SIDE)) return usage();
    if (state.panes[fileArg]) state.panes[fileArg].seen = true;
    saveState(stateFile, state);
    // 見終えたペインに、列の先頭を開く。編集の待ちは右にだけ開く
    const i = state.queue.findIndex((q) => q.mode !== "edit" || fileArg === "right");
    if (i < 0) {
      log(`見終えた: ${SIDE[fileArg]}のペイン。${state.queue.length ? "待ちの列は、右に開く編集だけ" : "待ちは無い"}`);
      return 0;
    }
    const [next] = state.queue.splice(i, 1);
    return open(fileArg, next.file, next.line ?? null, next.mode ?? "show");
  }

  const lineAt = rest.indexOf("--line");
  const line = lineAt >= 0 ? Number(rest[lineAt + 1]) : null;
  if (!["show", "edit"].includes(mode) || !fileArg || (lineAt >= 0 && !(line > 0))) return usage();
  const file = resolve(cwd, fileArg);
  if (!existsSync(file)) {
    error(`ファイルが無い: ${file}`);
    return 1;
  }
  const rightIsVim = VIMS.has(foreground(viewerPanes().right));
  if (mode === "edit") {
    const r = state.panes.right;
    // 右がまだ見終えていない読み物で、nvim でなければ（bat で開いている）、上書きせずに列に入れる
    if (r && !r.seen && r.mode === "show" && !rightIsVim) return enqueue({ file, line, mode: "edit" }, "右のペインがまだ見終えていない");
    return open("right", file, line, "edit");
  }
  const side = placeShow(state, rightIsVim);
  if (side === "queue") return enqueue({ file, line, mode: "show" }, "左も右も、まだ見終えていない");
  return open(side, file, line, "show");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.env.REPORT_DIR;
  if (!dir || !existsSync(dir)) {
    console.error("REPORT_DIR を付けて動かす（ペインの中身と待ちの列を REPORT_DIR/viewer.json に持つ）");
    process.exit(2);
  }
  const rex = (...a) => execFileSync("rex", a, { encoding: "utf8" });
  const sleep = (s) => execFileSync("sleep", [String(s)]);
  process.exit(run(process.argv.slice(2), { rex, sleep, stateFile: join(dir, "viewer.json") }));
}
