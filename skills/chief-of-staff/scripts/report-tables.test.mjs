#!/usr/bin/env node
// report-tables.mjs のテスト。PR の状態は readPr の代わりの関数で渡し、gh は呼ばない。
//   node --test 'skills/chief-of-staff/scripts/*.test.mjs'
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { addTask, doneTasks, main, nextIds, renderReport } from "./report-tables.mjs";

const A = "https://github.com/o/app/pull/1";
const B = "https://github.com/o/app/pull/2";
const C = "https://github.com/o/tool/pull/3";
const info = (url, state, extra = {}) => [url, { url, state, base: null, retarget: null, conflict: false, refsOnly: false, ...extra }];

test("nextIds: いちばん後の 2 文字の次から振る", () => {
  assert.deepEqual(nextIds([], 2), ["AA-1", "AA-2"]);
  assert.deepEqual(nextIds([{ id: "KK-1" }, { id: "MM-2" }, { id: "x" }], 1), ["NN-1"]);
  assert.deepEqual(nextIds([{ id: "ZZ-1" }], 1), ["AAA-1"]);
});

test("addTask と doneTasks: 印を付けて足し、印で外す。種類の言葉は決まったものだけ", () => {
  const st = { user_tasks: [{ id: "KK-1", what: "x", source: ["a"], staff: "chief", kind: "質問" }] };
  assert.equal(addTask(st, { what: "y", source: ["b"], staff: "staff-1", kind: "判断事項" }), "LL-1");
  assert.throws(() => addTask(st, { what: "z", source: ["c"], staff: "staff-1", kind: "その他" }), /--kind/);
  assert.throws(() => addTask(st, { what: "z", source: [], staff: "staff-1", kind: "質問" }), /--source/);
  assert.throws(() => addTask(st, { what: "z", source: ["c"], staff: "staff-1", kind: "質問", id: "KK-1" }), /もうある/);
  assert.deepEqual(doneTasks(st, ["KK-1", "QQ-9"]), { removed: 1, missing: ["QQ-9"] });
  assert.deepEqual(st.user_tasks.map((t) => t.id), ["LL-1"]);
});

test("renderReport: 状態の言葉、マージ済みの知らせとスタックから外すこと、リポジトリが 2 つなら名前を付ける", () => {
  const status = {
    staff: [{ name: "staff-1", state: "作業中", pr: B }],
    prs: [
      { url: A, staff: "staff-2", unit: "u1" },
      { url: B, staff: "staff-1", unit: "u2" },
      { url: C, staff: "staff-3", unit: "u3" },
    ],
    user_tasks: [],
  };
  const infos = new Map([info(A, "マージ済み"), info(B, "レビュー待ち"), info(C, "レビュー待ち", { conflict: true, base: "feat" })]);
  const r = renderReport(status, infos);
  assert.deepEqual(r.kept.map((p) => p.url), [B, C]);
  const lines = r.text.split("\n");
  assert.equal(lines[0], `マージされた: [app#1](${A})`);
  assert.ok(lines.includes(`| 1 | [app#2](${B}) | staff-1 | u2 | 作業中（staff-1） |`));
  assert.ok(lines.includes(`| 2 | [tool#3](${C}) | staff-3 | u3 | 衝突あり（staff-3 が解く）、base: feat |`));
  assert.ok(lines.includes("| --- | --- | --- | --- | --- |"));
  assert.ok(lines.includes("ユーザタスク: なし"));
});

test("renderReport: 1 つのリポジトリなら番号だけ。Closes なし、付け替え要はユーザタスクにも出す", () => {
  const status = {
    staff: [],
    prs: [
      { url: A, staff: "staff-2", unit: "u1" },
      { url: B, staff: "staff-2", unit: "u2" },
    ],
    user_tasks: [],
  };
  const infos = new Map([info(A, "レビュー待ち", { refsOnly: true }), info(B, "承認済み", { base: "x", retarget: { number: 9, url: "https://github.com/o/app/pull/9", to: "main" } })]);
  const { text } = renderReport(status, infos);
  assert.match(text, new RegExp(`\\| 1 \\| \\[#1\\]\\(${A}\\) .* Closes なし（staff-2 が確かめる） \\|`));
  assert.match(text, /承認済み、base: x、付け替え要（base の \[#9\]/);
  assert.match(text, /\| 1 \| \[#2\]\(.*\) の base を main に付け替えてからマージする.* \| 積んだ PR の扱い \|/);
});

test("renderReport: 作業中の PR に関わるユーザタスクは出さず、見に行く所は決まった書き方にする", () => {
  const status = {
    staff: [{ name: "staff-1", state: "質問中", pr: A }],
    prs: [{ url: A, staff: "staff-1", unit: "u" }],
    user_tasks: [
      { id: "KK-1", what: "A をレビュー", source: [A], staff: "staff-1", kind: "PR のレビュー・マージ", pr: A },
      { id: "KK-2", what: "案 A「x」か案 B「y」か", source: ["https://github.com/o/app/issues/5", "~/r/setting.md#採用した版", "node '/t/a.mjs'"], staff: "staff-1", kind: "判断事項" },
    ],
  };
  const { text } = renderReport(status, new Map([info(A, "レビュー待ち")]));
  assert.doesNotMatch(text, /KK-1/);
  // --pr が無くても、見に行く所が作業中の PR なら出さない。質問は出す
  const bySource = { ...status, user_tasks: [{ id: "KK-3", what: "r", source: [`${A}/files`], staff: "staff-1", kind: "PR のレビュー・マージ" }, { id: "KK-4", what: "q", source: [A], staff: "staff-1", kind: "質問" }] };
  const t2 = renderReport(bySource, new Map([info(A, "レビュー待ち")])).text;
  assert.doesNotMatch(t2, /KK-3/);
  assert.match(t2, /KK-4/);
  assert.match(text, /\| KK-2 \| 案 A「x」か案 B「y」か \| \[app#5\]\(https:\/\/github.com\/o\/app\/issues\/5\)<br>`~\/r\/setting.md` の「採用した版」<br>`node '\/t\/a.mjs'` \| staff-1 \| 判断事項 \|/);
});

test("renderReport: source は 1 つの文字列でもよい（状況のペインと同じ）", () => {
  const status = { staff: [], prs: [], user_tasks: [{ what: "w", source: "~/r/a.md", staff: "chief", kind: "質問" }] };
  assert.match(renderReport(status, new Map()).text, /\| 1 \| w \| `~\/r\/a.md` \| chief \| 質問 \|/);
  const prose = { ...status, user_tasks: [{ what: "w", source: "PR https://github.com/o/app/pull/1 と土台", staff: "chief", kind: "質問" }] };
  assert.match(renderReport(prose, new Map()).text, /\| w \| PR https:\/\/github.com\/o\/app\/pull\/1 と土台 \|/);
});

test("renderReport: 前の report から変わっていない表は 1 行、--full なら表", () => {
  const status = { staff: [], prs: [{ url: A, staff: "staff-1", unit: "u" }], user_tasks: [{ id: "AA-1", what: "w", source: ["s"], staff: "chief", kind: "質問" }] };
  const infos = new Map([info(A, "レビュー待ち")]);
  const first = renderReport(status, infos);
  const second = renderReport(status, infos, { last: first.digest });
  assert.match(second.text, /^PR スタック: 変わりなし（1 本）$/m);
  assert.match(second.text, /^ユーザタスク: 変わりなし（1 件）$/m);
  assert.match(renderReport(status, infos, { last: first.digest, full: true }).text, /### PR スタック/);
});

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "report-tables-"));
  writeFileSync(join(dir, "status.json"), JSON.stringify({ updated_at: "00:00:00", staff: [], prs: [{ url: A, staff: "staff-1", unit: "u" }], user_tasks: [] }));
});
const go = async (...argv) => {
  const out = [];
  const code = await main(argv, { dir, read: async (url) => ({ url, state: "マージ済み" }), log: (s) => out.push(s), error: (s) => out.push(s) });
  return { code, out: out.join("\n") };
};
const saved = () => JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));

test("main: add・list・done で status.json のユーザタスクを足し引きし、report でマージ済みをスタックから外す", async () => {
  assert.deepEqual(await go("add", "--what", "w", "--source", "s1", "--source", "s2", "--staff", "staff-1", "--kind", "質問"), { code: 0, out: "AA-1" });
  assert.deepEqual(saved().user_tasks[0].source, ["s1", "s2"]);
  assert.match((await go("list")).out, /^AA-1\t質問\tstaff-1\tw$/);
  assert.equal((await go("add", "--what", "w", "--source", "s", "--staff", "staff-1", "--kind", "なにか")).code, 2);
  assert.deepEqual(await go("done", "AA-1"), { code: 0, out: "外した: 1 件" });
  assert.equal((await go("done", "AA-1")).code, 1);
  const r = await go("report");
  assert.match(r.out, /^マージされた: \[#1\]/);
  assert.match(r.out, /PR スタック: なし/);
  assert.deepEqual(saved().prs, []);
  assert.notEqual(saved().updated_at, "00:00:00");
});

test("main: 使い方が違えば 2、status.json が無ければ 1", async () => {
  assert.equal((await go("nope")).code, 2);
  dir = mkdtempSync(join(tmpdir(), "report-tables-"));
  assert.equal((await go("list")).code, 1);
});
