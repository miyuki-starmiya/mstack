#!/usr/bin/env node
// pre-commit で、変えたファイルに関わるテストだけを流す。CI（.github/workflows/test.yml）は全部を流す。
// 使い方: node scripts/test-changed.mjs <変えたファイル>...（lefthook が {staged_files} を渡す）
// 関わるテスト: 変えたファイルがテスト（*.test.mjs）ならそれ。スクリプト（skills/<スキル>/scripts/*.mjs と、リポジトリの道具の scripts/*.mjs）なら、
// 同じディレクトリのテストのうち、そのファイルか、それを（間接にも）import するスクリプトの名前を中に書いているもの（import か、子プロセスで動かすパス）。
// 関わるテストが無ければ、何もせず 0 で終わる。
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export function testsFor(files, { list = (d) => readdirSync(d), read = (f) => readFileSync(f, "utf8"), exists = existsSync } = {}) {
  const out = new Set();
  for (const f of files) {
    if (!/^(skills\/[^/]+\/)?scripts\/[^/]+\.mjs$/.test(f)) continue;
    if (f.endsWith(".test.mjs")) {
      if (exists(f)) out.add(f);
      continue;
    }
    // 変えたファイルと、それを（間接にも）import しているスクリプトの名前を集める
    const dir = dirname(f);
    const files = list(dir).filter((n) => n.endsWith(".mjs"));
    const names = new Set([basename(f)]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const n of files.filter((x) => !x.endsWith(".test.mjs") && !names.has(x))) {
        const src = read(join(dir, n));
        if ([...names].some((m) => src.includes(`./${m}`))) {
          names.add(n);
          grew = true;
        }
      }
    }
    for (const t of files.filter((n) => n.endsWith(".test.mjs"))) {
      const path = join(dir, t);
      const src = read(path);
      if ([...names].some((m) => src.includes(m))) out.add(path);
    }
  }
  return [...out].sort();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tests = testsFor(process.argv.slice(2));
  if (tests.length === 0) {
    console.log("変えたファイルに関わるテストは無い");
    process.exit(0);
  }
  const r = spawnSync(process.execPath, ["--test", ...tests], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
