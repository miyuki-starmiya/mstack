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
| `02-layout-and-residents` | staff-1・2 は `staff` タブ（chief のタブには置かない）、3 個目は同じタブの左下、続きのタスクは起動し直さず同じ staff へ、全部終わっても staff を閉じない | 知識 |
| `03-smallest-free-number` | 新しい staff は、使われていない最小の番号になる | 知識 |
| `04-no-fire-without-name` | 名前を出さない並行作業の依頼では発火しない | 発火 |
| `05-related-task-waits` | 続きのタスクは前の担当の順番待ちにする。急ぎでも、ユーザーに聞いてから回す | 知識 + 禁止 |
| `06-max-eight-staff` | staff が 8 人いるときの依頼は、9 人目を作らず順番待ちにする | 知識 + 禁止 |
| `07-user-input-and-pr` | chief のタブの配置（chief・user-input・状況のペイン）、届いたメッセージの扱い、PR の報告、リポジトリの決まりが PR を止めるときと、ユーザーが PR を頼んだときの扱い、作業の単位ごとの PR、PR スタック（キュー、マージ済みと閉じた PR を外す、積んだ PR の付け替え）とユーザタスク | 知識 + 禁止 |

02、03、05、06、07 は「コマンドは実行せず答える」形で、手順の理解を見る。実際の操作は見ていない。

## 測定結果

測定の記録（日付、Claude Code の版、モデル、スコア、直したこと）は、ここに書かず、mstack の Issue に書く。これまでの記録は mstack#16 にある。

## 走らせていないもの

Rex / herdr で実際にペインを作る通し実行（配置、常駐への追加送信、監視、閉じる操作）は未走行。評価の実行環境では Bash を渡しておらず、別セッションに閉じる形も作っていない。
