#!/usr/bin/env node
// PR スタックの状態を、PR ごとに 1 行で出す。chief が報告の前に 1 回だけ呼ぶ。
// 使い方: node pr-status.mjs <PR の URL>...
// 列（タブ区切り）: URL、状態、積んだ PR なら「base: <ブランチ>」、付け替えが要れば「付け替え要: base の #<n> はマージ済み。base を <既定のブランチ> にしてからマージ」、
//   base と衝突していれば「衝突あり: …」、GitHub がまだ判定していなければ「衝突: 判定中 …」、
//   本文が Issue を Refs で指すだけで Closes が無ければ「Closes なし: …」
// 状態: draft / レビュー待ち / 変更を求められた / 承認済み / マージ済み / 閉じた / 読めない
// レビューの要らないリポジトリでは reviewDecision が空なので、開いた PR はレビュー待ちと出す
import { readPr } from "./github.mjs";

const urls = process.argv.slice(2);
if (urls.length === 0) {
  console.error("使い方: node pr-status.mjs <PR の URL>...");
  process.exit(2);
}

const infos = await Promise.all(urls.map(readPr));
for (const i of infos) {
  const cols = [i.url, i.state];
  if (i.base) cols.push(`base: ${i.base}`);
  if (i.retarget) cols.push(`付け替え要: base の #${i.retarget.number} はマージ済み。base を ${i.retarget.to} にしてからマージ`);
  if (i.conflict) cols.push(`衝突あり: base の ${i.pr.baseRefName} と衝突。staff が解くまで、レビューもマージも頼まない`);
  if (i.mergeUnknown) cols.push("衝突: 判定中（GitHub がまだ判定していない）。少し置いて読み直す");
  if (i.refsOnly) cols.push("Closes なし: 本文は Issue を Refs で指すだけで、マージしても閉じない。この PR で Issue が終わるなら、マージの前に staff に本文を Closes に直させる");
  process.stdout.write(`${cols.join("\t")}\n`);
}
