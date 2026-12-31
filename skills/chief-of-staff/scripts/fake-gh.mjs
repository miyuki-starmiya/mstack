// テストで本物の gh の代わりに使う偽物を作る（github.test.mjs、pr-status.test.mjs、status-pane.test.mjs）。
// 作ったディレクトリを PATH の先頭に置くと、execFile("gh", …) がこれを呼ぶ。答えは responses の、引数をつないだ文字列の前方一致で決める。
// 合うものが無ければ、終了コード 1（gh の失敗）にする。ネットワークには出ない。
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export function fakeGh(responses = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fake-gh-"));
  writeFileSync(join(dir, "responses.json"), JSON.stringify(responses));
  const bin = join(dir, "gh");
  writeFileSync(
    bin,
    `#!/usr/bin/env node
const r = JSON.parse(require("node:fs").readFileSync(${JSON.stringify(join(dir, "responses.json"))}, "utf8"));
const args = process.argv.slice(2).join(" ");
const key = Object.keys(r).sort((a, b) => b.length - a.length).find((k) => args.startsWith(k));
if (key === undefined) process.exit(1);
process.stdout.write(typeof r[key] === "string" ? r[key] : JSON.stringify(r[key]));
`,
  );
  chmodSync(bin, 0o755);
  return { dir, path: `${dir}${delimiter}${process.env.PATH}` };
}
