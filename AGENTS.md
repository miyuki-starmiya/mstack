# AGENTS.md

mstack で作業する AI エージェント（Claude Code、Cursor など）への決まり。人向けの説明は `README.md`。

## 書く場所

- Issue: なぜ（Why）と、時系列のログ（進み具合、確認と回答、日付つきの経過、決まりの元になった出来事）
- PR: 何を変えたか（What）
- コードベース: 確定したことのマスターデータ。常に最新にし、時系列を持たせない（日付つきの経過、「〜したことがある」「前の版では」の履歴、評価の測定の記録を書かない）。決まりの理由は、時系列を持たない 1 文で添える

## スクリプト

- スキルのスクリプト（`skills/<スキル>/scripts/`）と、リポジトリの道具（`scripts/`）は、Node の `.mjs` で書く。sh（bash、zsh）では書かない
  - 理由: macOS・Linux・WSL・Windows で同じに動く。シェルの引用符、`$` や `!` の展開、glob、bash の版の違い（macOS の bash 3.2 など）でつまずかない
  - 依存は足さず、Node の標準だけで書く。先頭に `#!/usr/bin/env node` を付ける
  - ほかのコマンド（`gh`、`git`、`rex` など）は、`child_process` の `spawnSync` か `execFileSync` に引数の配列で渡す。文字列をシェルに通さない
  - スキルの文書からは、`node "${CLAUDE_SKILL_DIR}/scripts/<名前>.mjs"` のように `node` を付けて呼ぶ（実行の権限や拡張子の関連付けに頼らない）
  - **スクリプトを足す・直すときは、テストも書く。** 同じディレクトリに `<名前>.test.mjs` を置き、`node:test` で書く（`node --test 'skills/*/scripts/*.test.mjs' 'scripts/*.test.mjs'` で全部が走る）。GitHub Actions の `.github/workflows/test.yml` が、PR と main への push ごとに全部を流す。pre-commit は、変えたファイルと、それを import するスクリプトのテストだけを流す（`scripts/test-changed.mjs`）。テストは CI の runner（ubuntu）で動くように書き、Rex や macOS に依らない。道具は Node の `node:test`（依存を足さないため。vitest は使わない）。評価（evals）はモデルの振る舞いを見るもので、スクリプトのテストの代わりにならない。外のコマンド（`rex`、`gh` など）は差し替えられる形にする: 関数に `rex` や `sleep` を引数で渡す（`viewer.mjs` の `run()`）か、偽物を `PATH` の先に置く（chief-of-staff の `fake-gh.mjs`）。CLI として動かす所は `import.meta.url` が `process.argv[1]` のときだけにし、import しても動き出さないようにする。理由: スクリプトが増えて、直した所が別の所を壊しても、手で試すだけでは気づけないため
  - 書いたら `node --check` で文法を確かめる。sh から書き直したときは、元の sh と同じ結果になることを、小さな標本で確かめる
- ユーザーに貼ってもらう使い捨てのスクリプトも `.mjs` にし、`node '<パス>'` の 1 行で渡す（chief-of-staff の決まり）。長いコマンドをそのまま貼らせない
- 評価のケースの `scaffold_script` も中身は `.mjs`（`evals/*/scaffold.mjs`）に書き、`case.yaml` からは `scaffold.sh` を指す。`scaffold.sh` は `exec node "$(dirname "$0")/scaffold.mjs"` の 1 行だけにする
  - 理由: `claude plugin eval --scaffold` は、`scaffold_script` のファイルを shebang に関わらず bash で動かし、値にはコマンドではなくパスしか書けない（Claude Code 2.1.358 で確かめた）。cwd は評価のワークスペースで、ケースのディレクトリではないので、`scaffold.mjs` は `$0` から探す
  - `scaffold.mjs` は cwd に相対のパスでファイルを置く
- ツールの設定ファイル（`lefthook.yml` の `run:` など）に書く 1 行のコマンドは、スクリプトではないので、この決まりの外
