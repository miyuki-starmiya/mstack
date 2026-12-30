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
//   Backspace で 1 文字消す。Ctrl+U で入力を全部消す。Ctrl+C は、入力があれば消し、無ければ終える。Ctrl+D は、入力が無ければ終える
//
// 拡張キーの列（modifyOtherKeys の ESC [27;<修飾>;13~、CSI u の ESC [13;<修飾>u）と、
// bracketed paste（ESC [200~ … ESC [201~）を読み、ほかの制御の列（矢印など）は入力に入れずに捨てる。
//
// 書くときは .tmp に書いてから rename する（chief が書いている途中のファイルを読まないため）。
// 送るのは 1 回だけ。送れなければエラーを出し、送り直さない（同じ入力を二度届けないため）。
import { spawnSync } from "node:child_process";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";

const reportDir = process.env.REPORT_DIR;
const chief = process.env.CHIEF;
if (!reportDir || !chief) {
  console.error("REPORT_DIR と CHIEF（chief の宛先）を指定する");
  process.exit(2);
}
if (!process.stdin.isTTY) {
  console.error("端末の中で動かす");
  process.exit(2);
}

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

// 表示。入力が変わるたびに、プロンプトから描き直す
const PROMPT = "> ";
const CONT = "  ";
let buffer = "";
let drawnRows = 0;

function charWidth(cp) {
  if (cp < 0x20) return 0;
  const wide =
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd);
  return wide ? 2 : 1;
}
const width = (s) => [...s].reduce((w, c) => w + charWidth(c.codePointAt(0)), 0);

function render() {
  const cols = process.stdout.columns || 80;
  const lines = buffer.split("\n").map((l, i) => (i === 0 ? PROMPT : CONT) + l);
  let out = drawnRows > 1 ? `\x1b[${drawnRows - 1}A` : "";
  out += "\r\x1b[J" + lines.join("\r\n");
  drawnRows = lines.reduce((rows, l) => rows + Math.max(1, Math.ceil(width(l) / cols) || 1), 0);
  process.stdout.write(out);
}

function insert(text) {
  buffer += text.replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
  render();
}

function submit() {
  process.stdout.write("\r\n");
  drawnRows = 0;
  const text = buffer;
  buffer = "";
  if (text.trim() !== "") console.log(deliver(text));
  render();
}

function quit() {
  process.stdout.write("\x1b[?2004l\r\n");
  process.exit(0);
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
        pending = s;
        return;
      }
      if (s[1] === "\r" || s[1] === "\n") {
        insert("\n"); // Alt（Option）+Enter
        s = s.slice(2);
        continue;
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
        const seq = m[0];
        s = s.slice(seq.length);
        if (seq === "\x1b[200~") {
          pasting = true;
          continue;
        }
        const mok = /^\x1b\[27;(\d+);13~$/.exec(seq); // modifyOtherKeys の Enter
        const csiu = /^\x1b\[13(?:;(\d+))?u$/.exec(seq); // CSI u の Enter
        const mod = mok ? Number(mok[1]) : csiu ? Number(csiu[1] || 1) : 0;
        if (mod > 1) insert("\n");
        else if (mod === 1) submit();
        continue; // ほかの列（矢印、ファンクションキーなど）は捨てる
      }
      s = s.slice(2); // ESC と 1 文字（Alt+文字など）は捨てる
      continue;
    }
    s = s.slice(c.length);
    if (c === "\r") {
      flush();
      submit();
    } else if (c === "\n") {
      text += "\n"; // Ctrl+J
    } else if (c === "\x7f" || c === "\b") {
      flush();
      buffer = [...buffer].slice(0, -1).join("");
      render();
    } else if (c === "\x15") {
      flush();
      buffer = "";
      render();
    } else if (c === "\x03") {
      flush();
      if (buffer === "") quit();
      buffer = "";
      render();
    } else if (c === "\x04") {
      flush();
      if (buffer === "") quit();
    } else if (c >= " " || c === "\t") {
      text += c;
    }
  }
  flush();
}

const decoder = new StringDecoder("utf8");
process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.on("data", (b) => handle(decoder.write(b)));
process.on("exit", () => process.stdout.write("\x1b[?2004l"));
process.stdout.write("\x1b[?2004h");
console.log("chief への入力をどうぞ（Enter で送る。Shift+Enter、Alt+Enter、Ctrl+J で改行。終えるときは Ctrl+D）");
render();
