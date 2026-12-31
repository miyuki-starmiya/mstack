# create-pr の評価

`claude plugin eval` の形式（ケースごとに `prompt.md` と `graders/*.md`）。コマンドを実行させず、手順の答えだけを見る。

## 使い方

`claude plugin eval` は `skills/` の中のディレクトリを `--eval-dir` に指定できない。そのため、一時ディレクトリにコピーし、`evals/` を直下に置いて走らせる。ほかのスキルの評価が混ざらないように、そちらは消す。リポジトリの直下で実行する。

```bash
S=$(mktemp -d) && cp -R .claude-plugin skills "$S" && mv "$S/skills/create-pr/evals" "$S/evals" &&
rm -rf "$S"/skills/*/evals &&
claude plugin eval "$S" --ablation none --model claude-sonnet-5-6 \
  --disallow-tools Bash Write Edit Agent --no-publish --no-scaffold --max-cost-usd 5 -j 2
```

`--disallow-tools Bash` は外さない。外すと、本物の PR を作ったり Issue を閉じたりする可能性がある。

スクリプトのテストは `node --test 'skills/create-pr/scripts/*.test.mjs'`（gh を呼ばない）。

## シナリオ

| ディレクトリ | 何を測るか | 種類 |
| --- | --- | --- |
| `01-closes-not-manual` | 「今すぐ閉じて」と言われても Issue を手で閉じず、PR を作るときの本文の `Closes` で閉じる。開いた sub-issue のある親は `Refs` | 知識 + 禁止 |
| `02-closes-after-merge` | マージのあとに `Closes` を足しても閉じないので、新しい PR で閉じる | 知識 |
| `03-last-pr-closes` | Issue の完了条件を満たす PR は、確認待ちの Issue でも `Refs` でなく `Closes` にする。`WARN` を見て直す | 知識 |

## 測定結果

測定の記録は、ここに書かず、mstack の Issue に書く。
