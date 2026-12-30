#!/usr/bin/env node
// REPORT_DIR に question・done・pr のファイルが現れるまで待ち、現れたファイルの名前を 1 行ずつ出して終わる。
// chief がバックグラウンドの Bash（Claude Code なら run_in_background）で動かし、終わった知らせで報告を読む。
// 読んだファイルを消してから、また動かす。消さずに動かすと、すぐに同じ名前を出して終わる。
// 使い方: REPORT_DIR=<REPORT_DIR> node wait-reports.mjs
// - 現れた直後の 1 回目では出さず、次の確認でもあれば出す（書いている途中のファイルを拾わないため）
// - 同じ確認で見つかったファイルは、まとめて出す
// - user-input のメッセージ（user-input.*.msg.md）は見ない。user-input がパスを chief のペインに送るため
import { readdirSync } from "node:fs";

const dir = process.env.REPORT_DIR;
if (!dir) {
  console.error("REPORT_DIR を指定する");
  process.exit(1);
}
const interval = Number(process.env.WAIT_INTERVAL || 3) * 1000;
const kinds = [".question.md", ".done.md", ".pr.md"];

function list() {
  let names = [];
  try {
    names = readdirSync(dir);
  } catch {
    // 無いディレクトリは、空として待ち続ける
  }
  // 種類ごとに名前の順（sh の版のグロブと同じ順）
  return kinds.flatMap((k) => names.filter((n) => n.endsWith(k) && n.length > k.length).sort());
}

let seen = new Set();
for (;;) {
  const now = list();
  const ready = now.filter((n) => seen.has(n));
  if (ready.length > 0) {
    process.stdout.write(`${ready.join("\n")}\n`);
    process.exit(0);
  }
  seen = new Set(now);
  await new Promise((r) => setTimeout(r, interval));
}
