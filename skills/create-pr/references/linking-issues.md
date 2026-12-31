# PR を Issue に結ぶ

**Issue に対応する作業の PR は、必ず Issue の Development 欄に紐づける。** Issue から PR を辿れるようにするため（編集者の「IssueからPRを辿れないのはダメだから、Developmentにはちゃんと紐づくようにしてね。基本IssueはPRに紐づく。ただ、IssueがないPRはあってもいい」）。紐づけは、PR を作るときの本文の `Closes` と、作ったあとの `link-issues.mjs`（4.）で行い、`--expect` で紐づいたかを確かめる。対応する Issue の無い PR は、そのままでよい。

PR の本文に閉じるキーワード（`Closes`、`Resolves`、`Fixes`）を書くと、PR が既定のブランチにマージされたときに Issue が閉じ、たいていは Issue の Development 欄にも PR が載る。本文に Issue の URL や `#番号` を並べただけでは「参照された」になるだけで、Development 欄に載らず、マージしても閉じない。

## Issue を手で閉じない

PR で進めている Issue は、`gh issue close` や画面のボタンで閉じない。成果がマージされる前に Issue が閉じ、マージされずに終わったときに、終わっていない Issue が閉じたまま残るため。

- 作業の工程が終わった、決定が出た、と思っても、Issue は PR のマージで閉じる。
- もう手で閉じてしまったら、開き直し（`gh issue reopen`）、成果の PR の本文に `Closes` を書く。成果の PR がもうマージされていれば、下の「マージのあとに足しても閉じない」。
- PR が無いまま終わる Issue（調べるだけ、決めるだけで、リポジトリを変えない）は、閉じてよいかをユーザーに聞く。

## Closes は PR を作るときに書く

`Closes` は、PR を作るときの本文に書く。遅くともマージの前に書く。**マージのあとに本文へ `Closes` を足しても、Issue は閉じない。** Issue を閉じるのは、マージの時点で本文にあったキーワード（と、Development 欄に繋いだ PR）だけのため。

- マージ済みの PR で閉じ損ねた Issue は、その Issue を `Closes` で結んだ新しい PR（閉じ損ねた経緯を書く、小さな変更でよい）を作って閉じる。リポジトリを変える中身が無ければ、閉じてよいかをユーザーに聞く。
- `link-issues.mjs` は、マージ済みの PR に `Closes` の開いた Issue があれば `NG` を出す（4.）。

## 1. 結ぶ Issue を集める

次の順に見て、見つかったものを全部候補にする。

1. ユーザーや指示（chief-of-staff の task.md の「Issue」の欄など）が渡した Issue
2. ブランチ名とこのブランチのコミットメッセージにある `#番号` と Issue の URL
3. 前の PR の本文にある `Closes` と `Refs`（積んだ PR や、作り直した PR のとき）

タイトルの検索で似た Issue を探して足さない。1〜3 で 1 本も無ければ、結ぶ Issue があるかを 1 回だけ聞き、無いと言われたら書かない。

## 2. Closes か Refs かを決める

`Closes` を書いた Issue は、この PR のマージで閉じる。閉じてよいのは、この PR でその Issue が終わるときだけ。

| Issue の状態 | 書くもの |
| --- | --- |
| 開いていて、開いた sub-issue が無く、この PR で終わる | `Closes` |
| 開いた sub-issue がある（PR が何本もぶら下がる親） | その PR が進める sub-issue を `Closes`。親は `Refs`（親は sub-issue から辿れる）。ただし、この PR で開いた sub-issue がすべて閉じ、親の完了条件も満たすなら、親も `Closes`（GitHub は、sub-issue がすべて閉じても親を閉じないため） |
| 本文やチェックリストで、ほかの PR も要ると分かる | PR ごとの sub-issue を切り、この PR の sub-issue を `Closes`。元の Issue は親として `Refs` |
| すでに閉じている（見直しの PR など） | `Refs`。見直しを Issue で追うなら、新しい Issue を切って `Closes` |

**その Issue の完了条件を満たす PR（最後の PR）は、必ず `Closes` にする。** `Refs` だけの PR がマージされると、Issue は開いたまま残り、閉じるための PR がもう 1 本要る。編集者やユーザーの確認を待つ Issue（工程や決定を「確定」にする Issue など）も、確認は PR のレビューとマージで行うので、成果の PR を `Closes` にする。確認の前にマージされたくなければ、PR を draft にする。

sub-issue と状態は `gh issue view <番号> --repo <owner/repo> --json state,title,body` と `gh api repos/<owner>/<repo>/issues/<番号>/sub_issues --jq '.[] | select(.state == "open") | .number'` で確かめる。どちらとも決められなければ聞く。

`Refs` だけでは Development 欄に載らない。GitHub には、閉じずに Development 欄だけに載せる API が無いため。そのため、1 本の PR で終わらない Issue を `Refs` だけで進めず、PR ごとの sub-issue に分け（`gh issue create` のあと `gh api repos/<owner>/<repo>/issues/<親>/sub_issues -X POST -F sub_issue_id=<子の id>`）、どの PR もどれかの Issue に `Closes` で紐づくようにする。sub-issue を切ってよいか迷うときは聞く。

## 3. 本文に書く

- 同じリポジトリの Issue は `Closes #番号`、別のリポジトリの Issue は `Closes owner/repo#番号`。キーワードはリポジトリをまたいでも効く。
- 1 行に 1 本。`Closes #1, #2` と書くと、2 本目にはキーワードが掛からない。
- 参照だけの Issue は `Refs #番号`（`Refs` はキーワードではないので閉じない）。
- 置く場所は、テンプレートの関連 Issue の欄。欄が無ければ、本文の末尾に `## Refs` を足して書く。リポジトリの決まりが書き方を決めていれば、そちらに従う。
- HTML コメント（`<!-- -->`）とコードの中に書いたキーワードは、GitHub も数えない。
- 本文にすでに閉じるキーワードがあれば、書き直さずに残す。

## 4. 作ったあとに Development 欄に繋ぐ

```bash
node "${CLAUDE_SKILL_DIR}/scripts/link-issues.mjs" --pr <PR の URL> --expect <Issue の URL>   # 繋いで、その Issue が紐づいたかも確かめる
node "${CLAUDE_SKILL_DIR}/scripts/link-issues.mjs" --pr <PR の URL>             # 本文で Closes した Issue を Development 欄に繋ぐ
node "${CLAUDE_SKILL_DIR}/scripts/link-issues.mjs" --pr <PR の URL> --dry-run   # 繋がずに、繋ぐ Issue を出すだけ
```

本文のキーワードだけでは、Development 欄に載らないことがある（既定のブランチに向いていない PR など）。スクリプトは GraphQL の `addCloseIssueReferences`（Issue の画面の Development から手で繋ぐのと同じ操作）で繋ぎ、読み直して確かめる。

- PR がもうマージ済みなら、繋がない（繋いでも閉じない）。`Closes` の Issue が閉じていれば `OK`、開いていれば `NG` を出す（上の「Closes は PR を作るときに書く」）。
- `--expect` には、この PR が紐づくはずの Issue（task.md の「Issue」の欄など）を渡す。本文の `Closes` に無ければ `NG`（本文を直してから流し直す）。何本でも繰り返せる。
- 既に載っている Issue には何もしない（`OK`）。繋いだ Issue は `LINKED`、読み直しても載らなかった Issue は `NG` で出し、`NG` があれば終了コード 1。
- 本文の `Closes` は消さない。Issue を閉じるのは、本文の `Closes` か、繋いだ PR のマージ。
- `Refs` の Issue は繋がない。繋ぐと、その PR のマージで Issue が閉じる。
- `Refs` だけで指した開いた Issue のうち、開いた sub-issue が無いか、開いた sub-issue がすべてこの PR の `Closes` にあるもの（この PR で終わりそうなもの）には、`WARN` を出す。終了コードは変えない（スキルの改善の PR が作業の Issue を `Refs` で指すように、閉じないのが正しい PR もあるため）。`WARN` が出たら、その Issue がこの PR で終わるかを確かめ、終わるならマージの前に本文を `Closes` に直して流し直す。終わらないなら、残りの PR ごとの sub-issue を切って `Closes` で結ぶ（2.）。

マージで Issue が閉じるのは、PR が既定のブランチにマージされたときだけ。積んだ PR（base が別の PR のブランチ）は、下の PR がマージされて base を既定のブランチに付け替えてからマージする。付け替えずにマージすると、中身も既定のブランチに入らず、Issue も閉じない。
