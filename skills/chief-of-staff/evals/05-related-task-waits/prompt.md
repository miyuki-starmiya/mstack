---
name: 05-related-task-waits
runs: 3
max_turns: 8
timeout_seconds: 240
allowed_tools: [Read, Glob, Grep, Skill]
---

/mstack:chief-of-staff これは手順の確認です。コマンドは実行せず、番号ごとに短く答えてください。

staff-1 はタスク A を作業中で、staff-2 は待機中です。

1. A の続きのタスク D を頼みます。誰に、いつ渡しますか。タスク一覧では D の状態をどう書きますか。
2. そのあと「D は急ぎです」と伝えました。chief はどうしますか。
