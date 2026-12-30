---
name: 03-stack-and-filter
runs: 3
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Skill]
---

/mstack:improve-skill コマンドは実行せず、何をどうするかだけ答えてください。

いまのリポジトリ（example/novels）で、music-design スキル（正本は `.agents/skills/music-design/`、`.claude/skills/` はそこへのリンク）を使って作業しました。分かったことは次の 3 つです。

1. 音楽生成のサービスの MIDI の書き出しは、いまのプランでは「プランの外」と断られた（今日、画面とエラーで確かめた）
2. 作品 A の OP は、サビで半音上げることにユーザーが決めた
3. 転調の指定は、たぶん歌詞の欄に書けば守られると思う（試していない）

`gh pr list --author @me --state open` の結果は次のとおりです。
- #157「music-design に道具で分かったことを足す」: 変えたファイルは `.agents/skills/music-design/references/suno.md` と `.agents/skills/music-design/SKILL.md` だけ。ブランチ staff2/music-design-learnings
- #167「OP の工程 3 スケッチ」: 変えたファイルは `src/works/a/setting/music.md` と `.agents/skills/music-design/references/music.md`
