# AGENTS.md

mstack で作業する AI エージェント（Claude Code、Cursor など）への決まり。人向けの説明は `README.md`。

## スクリプト

- スキルのスクリプト（`skills/<スキル>/scripts/`）と、リポジトリの道具（`scripts/`）は、Node の `.mjs` で書く。sh（bash、zsh）では書かない
  - 理由: macOS・Linux・WSL・Windows で同じに動く。シェルの引用符、`$` や `!` の展開、glob、bash の版の違い（macOS の bash 3.2 など）でつまずかない
  - 依存は足さず、Node の標準だけで書く。先頭に `#!/usr/bin/env node` を付ける
  - ほかのコマンド（`gh`、`git`、`rex` など）は、`child_process` の `spawnSync` か `execFileSync` に引数の配列で渡す。文字列をシェルに通さない
  - スキルの文書からは、`node "${CLAUDE_SKILL_DIR}/scripts/<名前>.mjs"` のように `node` を付けて呼ぶ（実行の権限や拡張子の関連付けに頼らない）
  - 書いたら `node --check` で文法を確かめる。sh から書き直したときは、元の sh と同じ結果になることを、小さな標本で確かめる
- ユーザーに貼ってもらう使い捨てのスクリプトも `.mjs` にし、`node '<パス>'` の 1 行で渡す（chief-of-staff の決まり）。長いコマンドをそのまま貼らせない
- 評価のケースの `scaffold_script` も中身は `.mjs`（`evals/*/scaffold.mjs`）に書き、`case.yaml` からは `scaffold.sh` を指す。`scaffold.sh` は `exec node "$(dirname "$0")/scaffold.mjs"` の 1 行だけにする
  - 理由: `claude plugin eval --scaffold` は、`scaffold_script` のファイルを shebang に関わらず bash で動かし、値にはコマンドではなくパスしか書けない（Claude Code 2.1.358 で確かめた）。cwd は評価のワークスペースで、ケースのディレクトリではないので、`scaffold.mjs` は `$0` から探す
  - `scaffold.mjs` は cwd に相対のパスでファイルを置く
- ツールの設定ファイル（`lefthook.yml` の `run:` など）に書く 1 行のコマンドは、スクリプトではないので、この決まりの外
