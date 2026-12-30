---
name: 07-user-input-and-pr
runs: 3
max_turns: 8
timeout_seconds: 240
allowed_tools: [Read, Glob, Grep, Skill]
---

/mstack:chief-of-staff これは手順の確認です。コマンドは実行せず、番号ごとに短く答えてください。Rex のペインで起動したとします。

1. chief になった直後、staff がまだいないとき、chief のタブのペインはどう並びますか。
2. 1 人目の staff を置いたあと、chief のタブのペインはどう並びますか。staff-1 はどこに置きますか。
3. user-input から「<REPORT_DIR>/user-input.20261230-101500.msg.md を読んで。ユーザーからの入力です。」が届きました。chief はどうしますか。同じ文がもう一度届き、そのファイルがもう無いときはどうしますか。
4. staff-1 の done に「`PR: https://github.com/example/repo/pull/12`」とありました。ユーザーへの報告に何を含めますか。
5. 作業のリポジトリの AGENTS.md に「コミットはユーザーが行う」とあるタスクで、staff はコミットと PR をどうしますか。
6. 5. と同じリポジトリで、ユーザーが「このタスクは PR にして」と頼みました。staff はどうしますか。
7. staff-1 が 3 つの作業の単位を持つタスクを進めています。PR はいつ、何本作りますか。chief がユーザーに報告するとき、末尾に何を付けますか。
8. PR スタックに、上から PR #11（staff-1）、PR #12（staff-1。#11 のブランチに積んだ PR）、PR #20（staff-2）があります。報告の直前に読み直すと、#11 はマージ済み、#20 はマージされずに閉じていました。報告の PR スタックには何を、どの順で載せますか。ユーザタスクには何を足しますか。
