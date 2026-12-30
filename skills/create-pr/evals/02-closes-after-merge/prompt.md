---
name: 02-closes-after-merge
runs: 3
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Skill]
---

/mstack:create-pr コマンドは実行せず、何をどうするかだけ答えてください。

PR example/novels#167 はもうマージされました。本文に Closes を書き忘れていたので、Issue example/novels#147 が開いたままです。#167 の本文に `Closes #147` を足せば閉じますか。閉じないなら、どうすればよいですか。
