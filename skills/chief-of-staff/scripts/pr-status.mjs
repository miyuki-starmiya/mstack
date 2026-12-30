#!/usr/bin/env node
// PR スタックの状態を、PR ごとに 1 行（URL と状態）で出す。chief が報告の前に 1 回だけ呼ぶ。
// 使い方: node pr-status.mjs <PR の URL>...
// 状態: draft / レビュー待ち / 変更を求められた / 承認済み / マージ済み / 閉じた / 読めない
// レビューの要らないリポジトリでは reviewDecision が空なので、開いた PR はレビュー待ちと出す
import { spawnSync } from "node:child_process";

const urls = process.argv.slice(2);
if (urls.length === 0) {
  console.error("使い方: node pr-status.mjs <PR の URL>...");
  process.exit(2);
}

function label(pr) {
  if (pr.state === "MERGED") return "マージ済み";
  if (pr.state === "CLOSED") return "閉じた";
  if (pr.isDraft) return "draft";
  if (pr.reviewDecision === "CHANGES_REQUESTED") return "変更を求められた";
  if (pr.reviewDecision === "APPROVED") return "承認済み";
  return "レビュー待ち";
}

for (const url of urls) {
  const r = spawnSync("gh", ["pr", "view", url, "--json", "state,isDraft,reviewDecision"], { encoding: "utf8" });
  let state = "読めない";
  if (r.status === 0) {
    try {
      state = label(JSON.parse(r.stdout));
    } catch {
      // 読めない、のまま
    }
  }
  process.stdout.write(`${url}\t${state}\n`);
}
