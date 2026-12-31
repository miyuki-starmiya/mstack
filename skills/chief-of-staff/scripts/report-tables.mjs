#!/usr/bin/env node
// 報告の末尾に付ける PR スタックとユーザタスクの表を、REPORT_DIR/status.json から作る（形は assets/status-report.md）。
// chief は表を手で書かない。status.json を直してから、このスクリプトの出力をそのまま貼る。報告の表と状況のペインが食い違わないようにするため。
// 使い方（REPORT_DIR を付ける）:
//   node report-tables.mjs report [--full]   PR を gh で読み直し、表を出す。マージ済み・閉じた PR は 1 行の知らせにして、スタックから外す。
//                                            前の report から変わっていない表は 1 行（「変わりなし」）にする。--full なら必ず表を出す
//   node report-tables.mjs add --what <要約> --source <見に行く所> [--source …] --staff <staff-N|chief> --kind <種類> [--pr <URL>] [--id <印>]
//                                            ユーザタスクを足し、付けた印（例: QQ-1）を出す。--pr は、その PR に関わるタスク（担当の staff が作業中なら表に出さない）
//   node report-tables.mjs done <印>...      済んだユーザタスクを外す
//   node report-tables.mjs list              ユーザタスクを、印と一緒に 1 行ずつ出す
// status.json は .tmp に書いてから mv する。gh は github.mjs の readPr で読む（テストでは PATH の偽物に差し替える）。
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readPr } from "./github.mjs";

export const KINDS = ["質問", "判断事項", "PR のレビュー・マージ", "許可の画面", "コミット待ちの変更", "積んだ PR の扱い", "実行してほしいスクリプト"];
const WORKING = new Set(["作業中", "質問中"]);

// 次の印。いまある印のうち、いちばん後の 2 文字（AA → BB → … → ZZ → AAA）の次に、-1 から振る
export function nextIds(tasks, count) {
  const heads = tasks.map((t) => /^([A-Z])\1*-\d+$/.exec(t.id ?? "")).filter(Boolean).map((m) => m[0].split("-")[0]);
  const rank = (h) => (h.length - 2) * 26 + (h.charCodeAt(0) - 65);
  const last = heads.length ? Math.max(...heads.map(rank)) : -1;
  const r = last + 1;
  const head = String.fromCharCode(65 + (r % 26)).repeat(2 + Math.floor(r / 26));
  return Array.from({ length: count }, (_, i) => `${head}-${i + 1}`);
}

export function addTask(status, { what, source, staff, kind, pr, id }) {
  if (!what || !source?.length || !staff || !KINDS.includes(kind)) {
    throw new Error(`--what、--source、--staff、--kind（${KINDS.join(" / ")}）が要る`);
  }
  status.user_tasks ??= [];
  const newId = id ?? nextIds(status.user_tasks, 1)[0];
  if (status.user_tasks.some((t) => t.id === newId)) throw new Error(`印 ${newId} はもうある`);
  status.user_tasks.push({ id: newId, what, source, staff, kind, ...(pr ? { pr } : {}) });
  return newId;
}

export function doneTasks(status, ids) {
  const before = status.user_tasks ?? [];
  const missing = ids.filter((id) => !before.some((t) => t.id === id));
  status.user_tasks = before.filter((t) => !ids.includes(t.id));
  return { removed: before.length - status.user_tasks.length, missing };
}

const repoName = (url) => /github\.com\/[^/]+\/([^/]+)\//.exec(url ?? "")?.[1] ?? "";
const numberOf = (url) => /\/(?:pull|issues)\/(\d+)/.exec(url ?? "")?.[1] ?? "?";

// 見に行く所の 1 つを、status-report.md の書き方にする
function sourceText(s, withRepo) {
  if (/\s/.test(s.trim()) && !s.startsWith("node ")) return s.trim(); // 文で書いた見に行く所は、そのまま
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+\/files/.test(s)) return `[${withRepo ? repoName(s) : ""}#${numberOf(s)} の変更](${s})`;
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(s)) return `[${withRepo ? repoName(s) : ""}#${numberOf(s)}](${s})`;
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+/.test(s)) return `[${repoName(s)}#${numberOf(s)}](${s})`;
  if (/^https?:\/\//.test(s)) return `[${s.replace(/^https?:\/\//, "").split("/")[0]} のページ](${s})`;
  if (s.startsWith("node ")) return `\`${s}\``;
  const [path, section] = s.split("#");
  return `\`${path}\`${section ? ` の「${section}」` : ""}`;
}

// 表を作る。infos は PR の URL ごとの readPr の結果。last は前の report の表の要約（変わっていなければ 1 行にするため）
export function renderReport(status, infos, { last = {}, full = false } = {}) {
  const prs = status.prs ?? [];
  const staff = status.staff ?? [];
  const repos = new Set(prs.map((p) => repoName(p.url)));
  const withRepo = repos.size > 1;
  const prLink = (url) => `[${withRepo ? repoName(url) : ""}#${numberOf(url)}](${url})`;
  const working = (url) => staff.find((s) => s.pr === url && WORKING.has(s.state));

  const notices = [];
  const kept = [];
  for (const p of prs) {
    const i = infos.get(p.url);
    if (i?.state === "マージ済み") notices.push(`マージされた: ${prLink(p.url)}`);
    else if (i?.state === "閉じた") notices.push(`マージされずに閉じた: ${prLink(p.url)}`);
    else kept.push(p);
  }

  const prRows = kept.map((p, k) => {
    const i = infos.get(p.url);
    const w = working(p.url);
    let state;
    if (w) state = `作業中（${w.name}）`;
    else if (i?.conflict) state = `衝突あり（${p.staff ?? "—"} が解く）`;
    else if (i?.refsOnly) state = `Closes なし（${p.staff ?? "—"} が確かめる）`;
    else state = i?.state ?? "読めない";
    if (i?.base) state += `、base: ${i.base}`;
    if (i?.retarget) state += `、付け替え要（base の ${prLink(i.retarget.url)} はマージ済み）`;
    return `| ${k + 1} | ${prLink(p.url)} | ${p.staff ?? "—"} | ${p.unit ?? ""} | ${state} |`;
  });

  // ユーザタスク: status.json のものと、付け替えが要る積んだ PR。担当の staff が作業中の PR に関わるものは出さない
  const tasks = (status.user_tasks ?? []).filter((t) => !(t.pr && working(t.pr)));
  for (const p of kept) {
    const i = infos.get(p.url);
    if (!i?.retarget || working(p.url)) continue;
    if (tasks.some((t) => t.kind === "積んだ PR の扱い" && t.pr === p.url)) continue;
    tasks.push({ what: `${prLink(p.url)} の base を ${i.retarget.to} に付け替えてからマージする（base の ${prLink(i.retarget.url)} はマージ済み）`, source: [p.url], staff: p.staff ?? "chief", kind: "積んだ PR の扱い" });
  }
  const taskRows = tasks.map((t, k) => `| ${t.id ?? k + 1} | ${t.what} | ${[t.source ?? []].flat().filter(Boolean).map((s) => sourceText(s, withRepo)).join("<br>")} | ${t.staff ?? "chief"} | ${t.kind} |`);

  const digest = (rows) => createHash("sha1").update(rows.join("\n")).digest("hex");
  const now = { prs: digest(prRows), tasks: digest(taskRows) };
  const out = [...notices];
  if (notices.length) out.push("");
  const section = (title, head, rows, key, unit) => {
    if (!rows.length) out.push(`${title}: なし`);
    else if (!full && last[key] === now[key]) out.push(`${title}: 変わりなし（${rows.length} ${unit}）`);
    else out.push(`### ${title}`, "", head, head.replace(/[^|]+/g, (c) => (c.trim() ? " --- " : c)), ...rows);
    out.push("");
  };
  section("PR スタック", "| # | PR | 担当 | 単位 | 状態 |", prRows, "prs", "本");
  section("ユーザタスク", "| # | 待っていること | 見に行く所 | 待っている staff | 種類 |", taskRows, "tasks", "件");
  return { text: out.join("\n").trimEnd(), kept, digest: now };
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};
const writeJson = (file, value) => {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
};
const time = () => new Date().toTimeString().slice(0, 8);

export async function main(argv, { dir, read = readPr, log = console.log, error = console.error }) {
  const statusFile = join(dir, "status.json");
  const lastFile = join(dir, "report-tables.last.json");
  const status = readJson(statusFile, null);
  if (!status) {
    error(`status.json が読めない: ${statusFile}`);
    return 1;
  }
  const [cmd, ...rest] = argv;
  const opt = (name) => rest.flatMap((a, i) => (a === name ? [rest[i + 1]] : []));
  if (cmd === "report") {
    const urls = (status.prs ?? []).map((p) => p.url);
    const infos = new Map((await Promise.all(urls.map(read))).map((i) => [i.url, i]));
    const r = renderReport(status, infos, { last: readJson(lastFile, {}), full: rest.includes("--full") });
    status.prs = r.kept;
    status.updated_at = time();
    writeJson(statusFile, status);
    writeJson(lastFile, r.digest);
    log(r.text);
    return 0;
  }
  if (cmd === "add") {
    try {
      const id = addTask(status, { what: opt("--what")[0], source: opt("--source"), staff: opt("--staff")[0], kind: opt("--kind")[0], pr: opt("--pr")[0], id: opt("--id")[0] });
      status.updated_at = time();
      writeJson(statusFile, status);
      log(id);
      return 0;
    } catch (e) {
      error(e.message);
      return 2;
    }
  }
  if (cmd === "done") {
    const ids = rest.filter((a) => !a.startsWith("--"));
    if (!ids.length) {
      error("外す印を渡す（例: node report-tables.mjs done QQ-1 QQ-2）");
      return 2;
    }
    const { removed, missing } = doneTasks(status, ids);
    status.updated_at = time();
    writeJson(statusFile, status);
    log(`外した: ${removed} 件${missing.length ? `。無かった印: ${missing.join(" ")}` : ""}`);
    return missing.length ? 1 : 0;
  }
  if (cmd === "list") {
    for (const t of status.user_tasks ?? []) log(`${t.id ?? "（印なし）"}\t${t.kind}\t${t.staff}\t${t.what}`);
    return 0;
  }
  error("使い方: node report-tables.mjs report [--full] / add --what … --source … --staff … --kind … / done <印>... / list");
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.env.REPORT_DIR;
  if (!dir || !existsSync(dir)) {
    console.error("REPORT_DIR を付けて動かす");
    process.exit(2);
  }
  process.exit(await main(process.argv.slice(2), { dir }));
}
