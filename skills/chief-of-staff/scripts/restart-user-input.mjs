#!/usr/bin/env node
// user-input のペインの中継を、このスクリプトと同じディレクトリの user-input.mjs で起動し直す（Rex。ペインは閉じない）。
// 使い方: REPORT_DIR='<REPORT_DIR>' node restart-user-input.mjs [--block <user-input の block>] [--chief <chief の block>] [--relay <user-input.mjs>]
//   block を省くと、ラベル chief と、同じタブのラベル user-input のペインを探す。--relay を省くと、同じディレクトリの user-input.mjs を使う。
//
// ユーザーの打ちかけを消さないため、Ctrl+C は送らない。次の順にし、どこかで外れたら何も打たずに止まる（終了コード 1）。
//   1. 画面の最後の行が空のプロンプト（「>」だけ）であることを確かめる。打ちかけがあれば止まる
//   2. Ctrl+D を送る（中継は、入力が空のときの Ctrl+D で終わる。入力があれば何もしない）。
//      Esc を持ち越している古い中継は 1 回目の Ctrl+D を Alt と組んで捨てるので、終わらなければもう 1 回だけ送る
//   3. ペインの前面のプロセスが シェルに戻ったことを、Rex の API で確かめてから、開くときと同じコマンドを打つ
//   4. 前面が node になり、中継の案内が画面に出たことを確かめる
// rex と sleep は restart() の引数で差し替えられる（restart-user-input.test.mjs）。
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SHELLS = new Set(["zsh", "bash", "fish", "sh", "dash", "nu"]);

// 起動し直す。0 は起動し直せた、1 は止まった（打ちかけ、終わらない、起動を確かめられない）か、ペインが見つからない
export function restart({ reportDir, relay, block, chief }, { rex, sleep, log = console.log, error = console.error }) {
  const session = JSON.parse(rex("whoami", "--json")).session_id;
  const blocks = JSON.parse(rex("block", "ls", "--json")).blocks;
  chief ??= blocks.find((b) => b.label === "chief")?.block_id;
  const chiefWindow = blocks.find((b) => b.block_id === chief)?.window_id;
  const ui = block ?? blocks.find((b) => b.label === "user-input" && b.window_id === chiefWindow)?.block_id;
  if (!chief || !ui) {
    error("chief と user-input のペインが見つからない（--block と --chief で指す）");
    return 1;
  }
  const foreground = () => {
    const out = rex("api", "call", "-s", session, "com.superlogical.terminal.process", JSON.stringify({ block_id: ui }));
    const fg = JSON.parse(out).foreground;
    return (fg?.name ?? fg?.argv0 ?? "").replace(/^-/, "");
  };
  const lastLine = () => rex("capture", "-b", ui, "--trim").trimEnd().split("\n").at(-1) ?? "";
  const stop = (why) => {
    error(`止まった（何も打っていない）: ${why}`);
    return 1;
  };

  if (!SHELLS.has(foreground())) {
    const last = lastLine();
    if (last.trim() !== ">") return stop(`打ちかけの入力がある。画面の最後の行: ${last}`);
    for (let i = 0; i < 2 && !SHELLS.has(foreground()); i++) {
      rex("send-key", "-b", ui, "ctrl+d");
      sleep(0.8);
    }
    if (!SHELLS.has(foreground())) return stop(`Ctrl+D で中継が終わらない。前面: ${foreground() || "（読めない）"}`);
  }
  rex("send", "-b", ui, `clear; REPORT_DIR='${reportDir}' CHIEF='${chief}' node '${relay}'`);
  rex("send-key", "-b", ui, "enter");
  for (let i = 0; i < 10 && foreground() !== "node"; i++) sleep(0.3);
  sleep(0.5);
  const screen = rex("capture", "-b", ui, "--trim");
  if (foreground() !== "node" || !screen.includes("chief への入力をどうぞ")) {
    error(`起動できたか確かめられない。前面: ${foreground() || "（読めない）"}。画面の末尾:`);
    error(screen.trimEnd().split("\n").slice(-3).join("\n"));
    return 1;
  }
  log(`起動し直した: ${ui}（中継: ${relay}）`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const reportDir = process.env.REPORT_DIR;
  const relay = arg("--relay") ?? join(dirname(fileURLToPath(import.meta.url)), "user-input.mjs");
  if (!existsSync(relay)) {
    console.error(`中継が無い: ${relay}`);
    process.exit(2);
  }
  if (!reportDir || !existsSync(reportDir)) {
    console.error("REPORT_DIR を付けて動かす（REPORT_DIR='<REPORT_DIR>' node restart-user-input.mjs）");
    process.exit(2);
  }
  const rex = (...a) => execFileSync("rex", a, { encoding: "utf8" });
  const sleep = (s) => execFileSync("sleep", [String(s)]);
  process.exit(restart({ reportDir, relay, block: arg("--block"), chief: arg("--chief") }, { rex, sleep }));
}
