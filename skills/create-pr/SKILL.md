---
name: create-pr
description: 今のブランチのコミットと差分から PR を作るか、開いている PR の本文を直す。対応する Issue は、PR を作るときの本文の Closes（別のリポジトリなら owner/repo#番号）で結び、作ったあとに Development 欄にも繋ぐ。Issue は手で閉じず、PR のマージで閉じる。名前を出されなくても、「PR を作って」「PR にして」「プルリクを出して」「この Issue を PR で閉じるようにして」「PR を Issue に紐付けて」と言われたとき、または chief-of-staff の staff の指示に従って PR を作るときに使う。ブランチの push と PR の作成・本文の更新、Development 欄への紐付けを GitHub に書き込む。マージと force push はしない。
---

# /create-pr

今のブランチの中身で PR を作るか、開いている PR を直す。対応する Issue は本文の `Closes` で結び、マージのときに閉じる。Issue を手で閉じない。

team-tools の create-pr（ai-tools）から、どのリポジトリでも同じ部分だけを移した。

## 1. ブランチを用意する

- 既定のブランチ（`gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`）では PR を作れない。既定のブランチにいれば、変更の中身から名前を決めて、新しいブランチを切る。名前はリポジトリの決まり（`AGENTS.md`、`CONTRIBUTING.md` など）に従い、無ければ `git log` のブランチ名の形に合わせる。
- 既存の PR に積むときは、その PR のブランチを、手元でも同じ名前で、1 つの worktree だけで持つ（`git worktree add --track -b <PR のブランチ> <パス> origin/<PR のブランチ>`）。手元を別の名前にして `git push origin <手元>:<PR のブランチ>` で積まない（同じブランチの写しが 2 か所にでき、取り違えのもとになる）。
- worktree でコミットするときは、元の作業ツリーにある `.gitignore` の依存（`node_modules` など）が worktree に無いことに気をつける。pre-commit のフックが手元の依存を呼ぶリポジトリ（`npx --no-install <道具>` など）では、コミットがフックで落ちる（lefthook 2.1.14 で確かめた）。元の作業ツリーの `node_modules` へのシンボリックリンクを worktree に張ってからコミットし、コミットのあとで消す。リンクは `node_modules/` の ignore に当たらず未追跡のファイルとして見えるので、`git add` しない。フックを `--no-verify` で飛ばさないのは、リポジトリの検査を通したコミットにするため。
- 未コミットの変更は、意味のまとまりごとに、パスを指定してコミットする（`git commit -- <パス>`）。メッセージの形は `git log --oneline -20` に合わせる。

## 2. 中身を読む

1. `git fetch origin <base>`（base は、積んだ PR なら下の PR のブランチ、それ以外は既定のブランチ。手元の base は古いことがあるので使わない）
2. `git log origin/<base>..HEAD --oneline --no-merges` で、このブランチのコミットを読む
3. `git diff origin/<base>...HEAD` で差分を読む（3 つのドットは分岐点からの差分）

## 3. 本文を書く

1. `.github/PULL_REQUEST_TEMPLATE.md`（無ければ `.github/pull_request_template.md`）があれば、その形で書く。無ければ「何をしたか」「確かめたこと」「確かめていないこと」の節で書く。テンプレートの HTML コメントは消さない。
2. **結ぶ Issue を決めて、PR を作るときの本文に書く。** マージのあとに `Closes` を足しても、Issue は閉じない。**Issue に対応する作業の PR は、必ずどれかの Issue を `Closes` で結び、Development 欄に紐づける**（Issue から PR を辿れるようにするため。対応する Issue の無い PR は、そのままでよい）。この PR で終わる Issue は `Closes #番号`（別のリポジトリなら `Closes owner/repo#番号`）。1 本の PR で終わらない Issue は、PR ごとの sub-issue に分けて、その sub-issue を `Closes` で結び、元の Issue は `Refs #番号` にする（`Refs` だけでは Development 欄に載らない）。**Issue の完了条件を満たす PR（最後の PR）は、必ず `Closes` にする。** `Refs` だけでマージすると Issue が開いたまま残るため。ユーザーの確認を待つ Issue も、確認は PR のマージで行うので `Closes` にする（確認の前にマージされたくなければ draft にする）。集め方、Closes と Refs の分け方、書き方は [references/linking-issues.md](references/linking-issues.md)。
3. **本文には、何を変えたか（What）を書く。** なぜ（Why）と経緯（進み具合、確認と回答、日付つきの経過）は、結んだ Issue の本文とコメントに書き、PR の本文からは `Closes` か `Refs` で指す。リポジトリのファイルは確定したことのマスターデータなので、経緯を PR の差分として書き足さない。
4. 本文はファイルに書いて渡す（`--body "$BODY"` やシェルの heredoc で渡すと、HTML コメントや記号が崩れることがある）。

## 4. PR を作る・直す

1. `git push -u origin HEAD`
2. PR が無ければ `gh pr create --base <base> --title "<タイトル>" --body-file <ファイル>`。作業が途中なら `--draft` を付ける。リポジトリの決まりが draft やラベルを決めていれば従う。
3. PR があれば `gh api repos/<owner>/<repo>/pulls/<番号> -X PATCH -f title="<タイトル>" -F body=@<ファイル>` で直す（`gh pr edit` は、Projects (classic) の GraphQL のエラーで落ちることがある）。
4. 作ったときも直したときも、本文で `Closes` した Issue を Development 欄に繋ぎ、紐づいたかを確かめる: `node "${CLAUDE_SKILL_DIR}/scripts/link-issues.mjs" --pr <PR の URL> --expect <紐づくはずの Issue の URL>`。終了コードが 0 で、その Issue に `OK` か `LINKED` が出れば紐づいている。`NG` なら直して流し直す。`WARN`（`Refs` だけで指した Issue が、この PR で終わりそうなのに閉じない）が出たら、その Issue がこの PR で終わるかを確かめ、終わるなら本文を `Closes` に直して流し直す。出力と終了コードの読み方は [references/linking-issues.md](references/linking-issues.md) の 4.。
5. `gh pr view <URL> --json mergeable` で base との衝突を読む。`CONFLICTING` なら、base を取り込んで解く（`git merge origin/<base>`）。force push はしない。

## 5. Issue を手で閉じない

PR で進めている Issue は、`gh issue close` でも画面でも閉じない。工程が終わった、決定が出た、と思っても、Issue は PR のマージで閉じる。手で閉じてしまったら開き直し、成果の PR に `Closes` を書く。成果の PR がもうマージされていれば、その Issue を `Closes` で結んだ新しい PR で閉じる（マージのあとに本文へ足しても閉じないため）。PR が無いまま終わる Issue は、閉じてよいかをユーザーに聞く。理由と例は [references/linking-issues.md](references/linking-issues.md) の「Issue を手で閉じない」。

## 6. 報告する

- PR の URL（draft ならそう書く）と、作ったか直したか
- `Closes` と `Refs` にした Issue と、`link-issues.mjs` の出力（`OK`・`LINKED`・`NG` の行）。Issue の無い PR なら、そう書く
- 衝突の有無
- マージはしない。積んだ PR なら、下の PR のマージのあとに base を既定のブランチに付け替えてからマージする、と添える
