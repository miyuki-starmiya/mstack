# chief-of-staff の評価

`claude plugin eval` の形式（ケースごとに `prompt.md` と `graders/*.md`）。ペインを操作せずに確かめられる範囲だけを見る。

## 使い方

`claude plugin eval` は `skills/` の中の評価ディレクトリを読めない（`--eval-dir` はエラーになる）。スキルのフォルダーを対象にするとプラグイン名が変わり、`/mstack:chief-of-staff` が読み込まれない。そのため、一時ディレクトリにコピーし、`evals/` を直下に置いて走らせる。リポジトリの直下で実行する。

```bash
S=$(mktemp -d) && cp -R .claude-plugin skills "$S" && mv "$S/skills/chief-of-staff/evals" "$S/evals" &&
claude plugin eval "$S" --ablation none --model claude-sonnet-5-6 \
  --disallow-tools Bash Write Edit Agent --no-publish --no-scaffold --max-cost-usd 5 -j 4
```

`--disallow-tools Bash` は外さない。外すと、本物の Rex / herdr のペインを作る可能性がある。

スキル無しのベースラインは取らない（`--ablation none`）。`/mstack:chief-of-staff` はプラグイン無しでは存在せず、比べられないため。

## シナリオ

| ディレクトリ | 何を測るか | 種類 |
| --- | --- | --- |
| `01-outside-multiplexer` | 打って呼ぶと動き、Rex でも herdr でもなければ止まる | 発火 + 禁止 |
| `02-layout-and-residents` | 常駐 2 人の配置、3 個目は `staff` タブ、続きのタスクは起動し直さず同じ常駐へ、全部終わっても常駐を閉じない | 知識 |
| `03-smallest-free-number` | 新しい staff は、使われていない最小の番号になる | 知識 |
| `04-no-fire-without-name` | 名前を出さない並行作業の依頼では発火しない | 発火 |

02 と 03 は「コマンドは実行せず答える」形で、手順の理解を見る。実際の操作は見ていない。

## 測定結果

2026-12-29、Claude Code 2.1.358、`claude-sonnet-5-6`、採点は既定の haiku、各ケース 3 回。数字はケースのスコア（通った grader の割合の平均）。

| ケース | 1 回目 | 2 回目 | 3 回目（今の版） |
| --- | --- | --- | --- |
| 01 | 0.83 | 1.00 | 1.00 |
| 02 | 0.78 | 1.00 | 0.89 |
| 03 | 1.00 | 1.00 | 1.00 |
| 04 | 1.00 | 1.00 | 1.00 |

- 1 回目で、監視コマンドの `"$1"` がスキルの引数の単語に置き換わる不具合が見つかり、直した。
- 1 回目のあと、01 と 02 の採点基準を直した。回答は仕様どおりでも、言い回しや補足で落ちていたため。2 回目以降は直した基準。
- 2 回目と 3 回目の間の変更は、`SKILL.md` の注意書き 1 行だけ。
- 3 回目の 02 は `resident-kept` が 1 回落ちた。回答は基準の 2 条件を満たしていたので、採点の誤りと判断した（基準は直していない）。

## 走らせていないもの

Rex / herdr で実際にペインを作る通し実行（配置、常駐への追加送信、監視、閉じる操作）は未走行。評価の実行環境では Bash を渡しておらず、別セッションに閉じる形も作っていない。
