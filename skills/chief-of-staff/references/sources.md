# 決まりの根拠

2026-12-29 に調べた英語の資料。本文の取得と要約は読み取り用のサブエージェントに任せ、下の「根拠にした決まり」はその報告に基づく。数値やしきい値（max 5、入れ替えの目安、`staff` タブの 3 人）は、このスキルで決めたもの。

| 記号 | 資料 | 日付 | 根拠にした決まり |
| --- | --- | --- | --- |
| A | [Anthropic, Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | 2025-11-26 | 常駐の入れ替えの引き継ぎメモ |
| B | [Anthropic, How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | 2025-06-13 | 指示に目的・出力の形・境界を書く。新しい文脈への引き継ぎ。同時に動かす数を抑える（トークンが増える） |
| C | [Cognition, Multi-Agents: What's Actually Working](https://cognition.com/blog/multi-agents-working) | 2026-04-22 | 文脈を渡し、手順は指示しない。発見を他のタスクに伝える。書き込みを分ける。文脈が膨らむと質が落ちる |
| D | [Claude Code Docs, Agent teams](https://code.claude.com/docs/en/agent-teams) | 日付なし（v2.1.317 までの記述。実験的機能） | 会話の履歴は引き継がれないので指示に書く。ファイルの持ち主を分ける。3〜5 人から始める。小さいタスクをまとめる |
| E | [asyncdot, Orchestrating Claude Code Agents: The Chief of Staff Pattern](https://asyncdot.com/blog/chief-of-staff-pattern-orchestrating-claude-code-sessions/) | 2026-09-19（自社ツールの宣伝を含み、実測はない） | コミットはパスを指定する。報告は証拠として扱えるように、確かめた方法を書かせる |
| F | [Redbison Dev, Chief of Staff Agents](https://redbison.dev/blog/chief-of-staff-ai-agent-multi-agent-guide) | 2026-11-01（2026-12-06 更新） | done の状態（完了・ブロック・失敗など）。承認の扱い |
| G | [Wikipedia, Completed staff work](https://en.wikipedia.org/wiki/Completed_staff_work) | 2025-01-26 更新 | いまは無し（検討したが、question の形の固定は入れていない） |
| 起点 | [aiforfounders, The chief of staff pattern](https://aiforfounders.co/frameworks/the-chief-of-staff-pattern) | 日付なし | **根拠に使っていない。** 試験中の 1 つのアプリの紹介で、受け渡しや状態管理の仕組みは書かれていない |
