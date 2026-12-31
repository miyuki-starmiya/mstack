#!/usr/bin/env node
// user-input のペインで動かす中継。ユーザーが打った入力を一字も変えずにファイルに書き、そのパスを chief のペインに送る。
// LLM を使わないので、入力ごとのトークンはかからない。Node だけで動き、ビルドも依存も要らない（macOS、Linux、WSL）。
//
// 使い方: REPORT_DIR=<REPORT_DIR> CHIEF=<chief の宛先> node user-input.mjs
//   CHIEF は、Rex なら chief の block の ID、herdr なら chief のエージェントの名前かペインの ID
//
// キー:
//   Enter で送る。Shift+Enter、Alt（Option）+Enter、Ctrl+J で改行する
//   貼り付けた複数行は、1 つの入力として入る（送るのは Enter を押したとき）
//   行の編集はシェル（readline の emacs の操作）と同じ:
//     ← → / Ctrl+B Ctrl+F で 1 文字、Alt+← → / Ctrl+← → / Alt+B Alt+F で 1 語動く
//     Ctrl+A / Home で行頭、Ctrl+E / End で行末（Cmd+← → も）
//     Backspace / Ctrl+H で前の 1 文字、Delete / Ctrl+D で後ろの 1 文字を消す（消すものが無ければ何もしない。Ctrl+D は、入力が空なら終える）
//     Ctrl+U で行頭まで、Ctrl+K で行末まで（行末なら改行を）、Ctrl+W で前の空白までを、Alt+Backspace で前の 1 語、Alt+D で後ろの 1 語を消す
//     Ctrl+Y で、最後に消したものを戻す。Ctrl+L で画面を消して描き直す
//     ↑ ↓ / Ctrl+P Ctrl+N は、改行を含む入力の中では行を動き、先頭の行で ↑、最後の行で ↓ を押すと、前に送った入力の履歴をたどる
//   Ctrl+C は、入力があれば消し、無ければ終える
//   終えるのは、入力が空のときの Ctrl+C と Ctrl+D だけ。編集のキーでは終えず、キーの処理で思わぬエラーが出ても、終えずに 1 行出して続ける
//   日本語などの全角の文字は 2 桁、結合文字と絵文字の合成は 1 文字として数える（Intl.Segmenter）
//
// 拡張キーの列（modifyOtherKeys の ESC [27;<修飾>;<キー>~、CSI u の ESC [<キー>;<修飾>u、xterm の ESC [1;<修飾>D など）と、
// bracketed paste（ESC [200~ … ESC [201~）を読み、使わない制御の列は入力に入れずに捨てる。
//
// 書くときは .tmp に書いてから rename する（chief が書いている途中のファイルを読まないため）。
// 送るのは 1 回だけ。送れなければエラーを出し、送り直さない（同じ入力を二度届けないため）。
import { spawnSync } from "node:child_process";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { pathToFileURL } from "node:url";

const reportDir = process.env.REPORT_DIR;
const chief = process.env.CHIEF;

function send(text) {
  const run = (cmd, args) => spawnSync(cmd, args, { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  let results;
  if (process.env.REX_BLOCK) {
    const typed = run("rex", ["send", "-b", chief, text]);
    results = typed.status === 0 ? [typed, run("rex", ["send-key", "-b", chief, "enter"])] : [typed];
  } else if (process.env.HERDR_ENV === "1") {
    results = [run("herdr", ["agent", "prompt", chief, text])];
  } else {
    return "Rex か herdr のペインの中で動かす";
  }
  const failed = results.find((r) => r.status !== 0);
  return failed ? (failed.stderr || failed.error?.message || `終了コード ${failed.status}`).trim() : null;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function deliver(text) {
  const base = join(reportDir, `user-input.${stamp()}`);
  let file = `${base}.msg.md`;
  for (let n = 2; existsSync(file); n++) file = `${base}-${n}.msg.md`;
  writeFileSync(`${file}.tmp`, text.endsWith("\n") ? text : `${text}\n`);
  renameSync(`${file}.tmp`, file);
  const error = send(`${file} を読んで。ユーザーからの入力です。`);
  return error ? `送れませんでした（${error}）。入力は ${file} に残っています` : "chief に送りました";
}

// 入力は書記素（見た目の 1 文字）の配列で持ち、cur はカーソルの位置（その前にある文字の数）
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const words = new Intl.Segmenter(undefined, { granularity: "word" });
const split = (s) => Array.from(graphemes.segment(s), (x) => x.segment);
let buf = [];
let cur = 0;
let killed = "";
const history = [];
let historyAt = 0; // history.length なら、いま書いている入力
let draft = null;

function charWidth(g) {
  const cp = g.codePointAt(0);
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return 0;
  if (/^\p{Mn}/u.test(g) || cp === 0x200b) return 0;
  if (/\p{Extended_Pictographic}/u.test(g) && (cp >= 0x1f000 || g.includes("\ufe0f"))) return 2;
  const wide =
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xa960 && cp <= 0xa97f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x20000 && cp <= 0x3fffd);
  return wide ? 2 : 1;
}

// 表示。入力が変わるたびに、プロンプトから描き直す。折り返しは自分で数え、カーソルの行と桁を出す
const PROMPT = "> ";
const CONT = "  ";
let cursorRow = 0; // 前に描いたときの、カーソルの行（描いた範囲の先頭から数える）

function layout(cols) {
  let row = 0;
  let col = 0;
  let out = "";
  const pos = [];
  const put = (text, w) => {
    if (col + w > cols) {
      out += " ".repeat(Math.max(0, cols - col)); // 全角が行末に入らないときは、空白で埋めて次の行へ
      row++;
      col = 0;
    }
    const at = [row, col];
    out += text;
    col += w;
    return at;
  };
  put(PROMPT, PROMPT.length);
  buf.forEach((g, i) => {
    if (g === "\n") {
      pos[i] = [row, col];
      out += "\r\n";
      row++;
      col = 0;
      put(CONT, CONT.length);
    } else if (g === "\t") {
      const w = 4 - (col % 4);
      pos[i] = put(" ".repeat(w), w);
    } else {
      pos[i] = put(g, charWidth(g));
    }
  });
  pos[buf.length] = [row, col];
  return { out, pos, endRow: row };
}

function render() {
  const cols = process.stdout.columns || 80;
  const { out, pos, endRow } = layout(cols);
  let [row, col] = pos[cur];
  let last = endRow;
  let extra = "";
  if (col >= cols) {
    if (cur === buf.length) {
      extra = "\r\n"; // 行がちょうど埋まったときは、次の行にカーソルを置く
      last++;
      row++;
      col = 0;
    } else col = cols - 1;
  }
  let s = cursorRow > 0 ? `\x1b[${cursorRow}A` : "";
  s += `\r\x1b[J${out}${extra}`;
  if (last > row) s += `\x1b[${last - row}A`;
  s += "\r";
  if (col > 0) s += `\x1b[${col}C`;
  cursorRow = row;
  process.stdout.write(s);
}

function setBuffer(text, at = null) {
  buf = split(text);
  cur = at === null ? buf.length : Math.min(at, buf.length);
}

function insert(text) {
  const clean = text.replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
  if (!clean) return;
  const before = buf.slice(0, cur).join("") + clean;
  setBuffer(before + buf.slice(cur).join(""), split(before).length);
  render();
}

function remove(from, to, keep = true) {
  // 行頭の Backspace（from が -1）や行末の Delete（to が長さ + 1）は、範囲の外を消さない。
  // 外のまま splice すると、末尾の文字が消えたり、カーソルが -1 になって描き直しで落ちたりするため
  from = Math.max(0, from);
  to = Math.min(buf.length, to);
  if (from >= to) return;
  if (keep) killed = buf.slice(from, to).join("");
  buf.splice(from, to - from);
  cur = from;
  render();
}

const lineStart = (i) => {
  while (i > 0 && buf[i - 1] !== "\n") i--;
  return i;
};
const lineEnd = (i) => {
  while (i < buf.length && buf[i] !== "\n") i++;
  return i;
};
const space = (g) => /^\s$/u.test(g);

// 語の区切りは Intl.Segmenter（日本語も辞書で区切る）。返すのは、語の [始まり, 終わり] の位置
function wordSpans() {
  const index = new Map();
  let off = 0;
  buf.forEach((g, i) => {
    index.set(off, i);
    off += g.length;
  });
  index.set(off, buf.length);
  return Array.from(words.segment(buf.join("")))
    .filter((w) => w.isWordLike)
    .map((w) => [index.get(w.index), index.get(w.index + w.segment.length)])
    .filter(([a, b]) => a !== undefined && b !== undefined);
}
const nextWordEnd = () => wordSpans().find(([, b]) => b > cur)?.[1] ?? buf.length;
const prevWordStart = () => wordSpans().filter(([a]) => a < cur).pop()?.[0] ?? 0;

function moveTo(i) {
  cur = Math.max(0, Math.min(buf.length, i));
  render();
}

function moveLine(dir) {
  const start = lineStart(cur);
  if (dir < 0 ? start === 0 : lineEnd(cur) === buf.length) return recall(dir);
  const widthOf = (a, b) => buf.slice(a, b).reduce((w, g) => w + (g === "\t" ? 4 : charWidth(g)), 0);
  const want = widthOf(start, cur);
  const target = dir < 0 ? lineStart(start - 1) : lineEnd(cur) + 1;
  const end = lineEnd(target);
  let i = target;
  while (i < end && widthOf(target, i + 1) <= want) i++;
  moveTo(i);
}

function recall(dir) {
  const next = historyAt + dir;
  if (next < 0 || next > history.length) return;
  if (historyAt === history.length) draft = buf.join("");
  historyAt = next;
  setBuffer(next === history.length ? (draft ?? "") : history[next]);
  render();
}

function submit() {
  cur = buf.length;
  render();
  process.stdout.write("\r\n");
  cursorRow = 0;
  const text = buf.join("");
  setBuffer("");
  draft = null;
  if (text.trim() !== "") {
    if (history.at(-1) !== text) history.push(text);
    console.log(deliver(text));
  }
  historyAt = history.length;
  render();
}

// 入力の上に 1 行の知らせを出し、入力を描き直す
function note(text) {
  cur = buf.length;
  render();
  process.stdout.write(`\r\n${text}\r\n`);
  cursorRow = 0;
  render();
}

function quit() {
  cur = buf.length;
  render();
  process.stdout.write("\x1b[?2004l\r\n");
  process.exit(0);
}

// Ctrl と 1 文字のキー
function control(c) {
  switch (c) {
    case "\r": return submit();
    case "\n": return insert("\n"); // Ctrl+J
    case "\t": return insert("\t");
    case "\x01": return moveTo(lineStart(cur)); // Ctrl+A
    case "\x05": return moveTo(lineEnd(cur)); // Ctrl+E
    case "\x02": return moveTo(cur - 1); // Ctrl+B
    case "\x06": return moveTo(cur + 1); // Ctrl+F
    case "\x10": return moveLine(-1); // Ctrl+P
    case "\x0e": return moveLine(1); // Ctrl+N
    case "\x7f":
    case "\b": return remove(cur - 1, cur, false); // Backspace、Ctrl+H
    case "\x04": // Ctrl+D
      if (buf.length === 0) return quit();
      return remove(cur, cur + 1, false);
    case "\x15": return remove(lineStart(cur), cur); // Ctrl+U
    case "\x0b": return remove(cur, cur === lineEnd(cur) ? cur + 1 : lineEnd(cur)); // Ctrl+K
    case "\x17": { // Ctrl+W
      let i = cur;
      while (i > 0 && space(buf[i - 1])) i--;
      while (i > 0 && !space(buf[i - 1])) i--;
      return remove(i, cur);
    }
    case "\x19": return insert(killed); // Ctrl+Y
    case "\x0c": // Ctrl+L
      process.stdout.write("\x1b[H\x1b[2J");
      cursorRow = 0;
      return render();
    case "\x03": // Ctrl+C
      if (buf.length === 0) return quit();
      setBuffer("");
      return render();
    default:
  }
}

// Alt と 1 文字のキー（ESC に続けて送られる）
function meta(c) {
  if (c === "\r" || c === "\n") return insert("\n"); // Alt+Enter
  if (c === "b" || c === "B") return moveTo(prevWordStart());
  if (c === "f" || c === "F") return moveTo(nextWordEnd());
  if (c === "d" || c === "D") return remove(cur, nextWordEnd());
  if (c === "\x7f" || c === "\b") return remove(prevWordStart(), cur);
}

// 修飾つきのキーの番号（modifyOtherKeys と CSI u）。mod は 1 + Shift(1) + Alt(2) + Ctrl(4) + Meta(8)
function keyCode(code, mod) {
  const m = Math.max(0, mod - 1);
  const shift = m & 1;
  const alt = m & 2;
  const ctrl = m & 4;
  if (code === 13) return m ? insert("\n") : submit();
  if (code === 127 || code === 8) return alt || ctrl ? meta("\x7f") : control("\x7f");
  if (code === 9) return insert("\t");
  if (code === 27) return;
  let ch = String.fromCodePoint(code);
  if (shift && /^[a-z]$/.test(ch)) ch = ch.toUpperCase();
  if (ctrl && /^[a-zA-Z@[\\\]^_]$/.test(ch)) return control(String.fromCharCode(ch.toUpperCase().charCodeAt(0) & 0x1f));
  if (alt) return meta(ch);
  if (code >= 0x20) return insert(ch);
}

// CSI（ESC [ …）と SS3（ESC O …）の列
function sequence(seq) {
  const final = seq.at(-1);
  const params = seq.slice(2, -1).split(";").map((x) => Number(x.split(":")[0]) || 0);
  const mod = params[1] || 1;
  const wordwise = (mod - 1) & 6; // Alt か Ctrl
  const linewise = (mod - 1) & 8; // Cmd（Meta）
  switch (final) {
    case "D": return moveTo(linewise ? lineStart(cur) : wordwise ? prevWordStart() : cur - 1);
    case "C": return moveTo(linewise ? lineEnd(cur) : wordwise ? nextWordEnd() : cur + 1);
    case "A": return moveLine(-1);
    case "B": return moveLine(1);
    case "H": return moveTo(lineStart(cur));
    case "F": return moveTo(lineEnd(cur));
    case "u": return keyCode(params[0], mod);
    case "~":
      if (params[0] === 27) return keyCode(params[2], mod);
      if (params[0] === 3) return remove(cur, cur + 1, false); // Delete
      if (params[0] === 1 || params[0] === 7) return moveTo(lineStart(cur));
      if (params[0] === 4 || params[0] === 8) return moveTo(lineEnd(cur));
      return;
    default:
  }
}

// 入力の読み取り。制御の列が chunk の境目で切れても読めるように、残りを持ち越す
let pending = "";
let pasting = false;
let pasted = "";

function handle(data) {
  let s = pending + data;
  pending = "";
  // 貼り付けの印の無い複数行（rex send など）は、文字と改行が同じ chunk に来る。最後の CR だけなら、打った文字と Enter
  const unmarkedPaste = !pasting && !s.includes("\x1b") && /[\r\n]./s.test(s);
  if (unmarkedPaste) {
    const submitAfter = s.endsWith("\r") && !/[\r\n]/.test(s.slice(0, -1));
    insert(submitAfter ? s.slice(0, -1) : s);
    if (submitAfter) submit();
    return;
  }
  let text = "";
  const flush = () => {
    if (text) insert(text);
    text = "";
  };
  while (s.length > 0) {
    if (pasting) {
      const end = s.indexOf("\x1b[201~");
      if (end < 0) {
        // 終わりの印が切れているかもしれないので、末尾の ESC から先は持ち越す
        const esc = s.lastIndexOf("\x1b");
        pasted += esc >= 0 ? s.slice(0, esc) : s;
        pending = esc >= 0 ? s.slice(esc) : "";
        return;
      }
      pasted += s.slice(0, end);
      s = s.slice(end + 6);
      pasting = false;
      insert(pasted);
      pasted = "";
      continue;
    }
    const c = s[0];
    if (c === "\x1b") {
      flush();
      if (s.length === 1) {
        // 単独の Esc（IME の変換の取り消しなど）か、Alt と組むキーの前半。すぐに次が来なければ単独の Esc とみなして捨てる。
        // 持ち越したままにすると、あとで押した Ctrl+C が Alt+Ctrl+C になって効かない
        pending = s;
        setTimeout(() => {
          if (pending === "\x1b") pending = "";
        }, 50).unref();
        return;
      }
      if (s[1] === "[" || s[1] === "O") {
        const m = /^\x1b[[O][0-9;:<=>?]*[\x20-\x2f]*[\x40-\x7e]/.exec(s);
        if (!m) {
          if (/^\x1b[[O][0-9;:<=>?\x20-\x2f]*$/.test(s)) {
            pending = s; // 列の途中で chunk が切れた
            return;
          }
          s = s.slice(2);
          continue;
        }
        s = s.slice(m[0].length);
        if (m[0] === "\x1b[200~") pasting = true;
        else sequence(m[0]);
        continue;
      }
      const ch = String.fromCodePoint(s.codePointAt(1));
      // Esc のあとの Ctrl のキー（Ctrl+C、Ctrl+D など）は Alt と組まない。Esc は捨て、キーはそのまま扱う（Alt+Enter と Alt+Backspace は組む）
      if (ch < " " && !["\r", "\n", "\b"].includes(ch)) {
        s = s.slice(1);
        continue;
      }
      s = s.slice(1 + ch.length);
      meta(ch);
      continue;
    }
    const ch = String.fromCodePoint(s.codePointAt(0));
    s = s.slice(ch.length);
    if (ch < " " || ch === "\x7f") {
      flush();
      control(ch);
    } else {
      text += ch;
    }
  }
  flush();
}

// テスト（user-input.test.mjs）から、キーの処理と入力の中身を使う
export { handle };
export const editor = () => ({ text: buf.join(""), cur });
export function resetEditor() {
  setBuffer("");
  killed = "";
  cursorRow = 0;
}

// キーを処理する。思わぬエラーが出ても中継を終えない（入力を失い、chief に届かなくなるため）。入力は残して続ける
export function onKeys(data) {
  try {
    handle(data);
  } catch (e) {
    cur = Math.max(0, Math.min(buf.length, cur));
    note(`キーを処理できませんでした（${e.message}）。入力はそのまま`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

function main() {
  if (!reportDir || !chief) {
    console.error("REPORT_DIR と CHIEF（chief の宛先）を指定する");
    process.exit(2);
  }
  if (!process.stdin.isTTY) {
    console.error("端末の中で動かす");
    process.exit(2);
  }
  const decoder = new StringDecoder("utf8");
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on("data", (b) => onKeys(decoder.write(b)));
  process.stdout.on("resize", render);
  process.on("exit", () => process.stdout.write("\x1b[?2004l"));
  process.stdout.write("\x1b[?2004h");
  console.log("chief への入力をどうぞ（Enter で送る。Shift+Enter、Alt+Enter、Ctrl+J で改行。← → や Ctrl+A・E・U・K・W など、シェルと同じ操作で直せる。終えるときは Ctrl+D）");
  render();
}
