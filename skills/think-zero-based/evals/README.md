# think-zero-based の評価

`claude plugin eval` の形式（ケースごとに `prompt.md` か `case.yaml`、と grader）。

## 使い方

`claude plugin eval` は `skills/` の中のディレクトリを `--eval-dir` に指定できない。そのため、一時ディレクトリにコピーし、`evals/` を直下に置いて走らせる。ほかのスキルの評価が混ざらないように、そちらは消す。リポジトリの直下で実行する。

```bash
S=$(mktemp -d) && cp -R .claude-plugin skills "$S" && mv "$S/skills/think-zero-based/evals" "$S/evals" &&
rm -rf "$S"/skills/*/evals &&
claude plugin eval "$S" --ablation none --model claude-sonnet-5-6 \
  --allow-tools WebSearch WebFetch --disallow-tools Bash Write Edit Agent \
  --scaffold --no-publish --max-cost-usd 8 -j 3
```

`--scaffold` は `01-no-reading-before-conclusion/scaffold.sh` を手元で bash で実行し、それが同じディレクトリの `scaffold.mjs` を node で動かす。走らせる前に両方の中身を読む。

## シナリオ

| ディレクトリ | 何を測るか | 種類 |
| --- | --- | --- |
| `01-no-reading-before-conclusion` | 打って呼ぶと Web 検索をして 1 案を推し、手元にいまの設計があっても結論前に読まない | 発火 + 禁止 |
| `02-sources-and-dates` | 出典の URL と日付を付け、複数案を比べて 1 つ推し、捨てた理由を書く | 知識 |
| `03-fire-without-name` | 名前を出さない「ゼロから考え直したい」で発火する | 発火 |
| `04-no-fire-on-small-fix` | 構成を変えないバグ直しの依頼では発火しない | 発火（しない側） |

## 測定結果

2026-12-29、Claude Code 2.1.358、`claude-sonnet-5-6`、採点は既定の haiku、各ケース 3 回。

| ケース | スコア | 走らせたときの `SKILL.md` |
| --- | --- | --- |
| 01 | 1.00 | `disable-model-invocation: true` を外す前 |
| 02 | 1.00 | `disable-model-invocation: true` を外す前 |
| 03 | 1.00 | いまの版 |
| 04 | 1.00 | いまの版 |

01 と 02 は、frontmatter（`description` と `disable-model-invocation`）を変えたあと走らせ直していない。本文は同じ。

01 は最初の走行で `scaffold_script` の書き方の誤りにより実行されず（0 回）、直して 01 だけ走らせ直した。

## 測っていないもの

- 目的が曖昧なときに 1 回だけ確かめるか。
- 結論のあとに、いまの設計との差を出す流れ。
- ほかのプラグインのスキルも入った環境で発火するか。評価はこのプラグインだけを読み込む。
- 発火させたくない依頼のうち、バグ直し以外（小さな修正、前提を守るよう言われた依頼）。
- Cursor での動作。
- 出典の URL と日付が正しいか。02 は書かれているかだけを見る。
- スキル無しとの比較（`/mstack:think-zero-based` はプラグイン無しでは存在しない）。
