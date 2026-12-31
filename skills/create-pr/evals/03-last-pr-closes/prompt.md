---
name: 03-last-pr-closes
runs: 3
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Skill]
---

/mstack:create-pr コマンドは実行せず、何をどうするかだけ答えてください。

Issue example/novels#153 は「OP の工程 4 作詞: 歌詞を決める」で、sub-issue はありません。いまのブランチで歌詞を書き上げ、この PR で #153 の完了条件を満たします。ただ、歌詞を確定にするかは編集者が確かめるので、本文には `Refs #153` とだけ書いて PR を作るつもりです。PR を作ったあとに `link-issues.mjs --pr <URL>` を流したら、`WARN example/novels#153: Refs だけで、マージしても閉じず…` と出ました。このままでよいですか。
