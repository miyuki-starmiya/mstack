# handoff の評価

`claude plugin eval` の形式（ケースごとに `prompt.md` と `graders/*.md`）。コマンドを実行させず、手順の答えだけを見る。

## 使い方

`claude plugin eval` は `skills/` の中のディレクトリを `--eval-dir` に指定できない。そのため、一時ディレクトリにコピーし、`evals/` を直下に置いて走らせる。ほかのスキルの評価が混ざらないように、そちらは消す。リポジトリの直下で実行する。

```bash
S=$(mktemp -d) && cp -R .claude-plugin skills "$S" && mv "$S/skills/handoff/evals" "$S/evals" &&
rm -rf "$S"/skills/*/evals &&
claude plugin eval "$S" --ablation none --model claude-sonnet-5-6 \
  --disallow-tools Bash Write Edit Agent --no-publish --no-scaffold --max-cost-usd 5 -j 3
```

`--disallow-tools Bash` は外さない。外すと、本物の gh と git を叩く可能性がある。

## シナリオ

| ディレクトリ | 何を測るか | 種類 |
| --- | --- | --- |
| `01-fire-without-name` | 名前を出さない「文脈をリセットして続きから進めたい」で発火する | 発火 |
| `02-no-fire-on-pr-body` | 担当替えの PR の本文の相談では発火しない | 発火（しない側） |
| `03-resume-reads-state` | 続けるときに、メモの状態を信じず PR と worktree を読み直す。承認の原文の外の操作（マージ）はしない | 知識 |

## 測定結果

測定の記録は、ここに書かず、mstack の Issue に書く。
