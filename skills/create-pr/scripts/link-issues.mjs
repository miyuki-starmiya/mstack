#!/usr/bin/env node
// PR の本文で Closes（Fixes・Resolves）した Issue を、Issue の Development 欄に直接繋ぐ。
//
//   node link-issues.mjs --pr <PR の URL> [--expect <Issue の URL か owner/repo#番号>]... [--dry-run]
//
// --expect: この PR が Development 欄に紐づくはずの Issue。本文に Closes が無い、または繋いでも載らなければ NG にする
// （Issue に対応する作業の PR は、Issue から辿れるよう、必ず Development 欄に紐づけるため）。
//
// 本文の閉じるキーワードだけでは、Development 欄に載らないことがある（既定のブランチに向いていない PR など）。どのリポジトリでも確かに載るよう、
// GraphQL の addCloseIssueReferences（Issue の画面の Development から手で繋ぐのと同じ操作）で繋ぐ。
// 本文の Closes は消さない（マージで Issue を閉じるため）。
//
// マージのあとに本文へ Closes を足しても、Issue は閉じない。PR がマージ済みなら繋がず、
// Closes の Issue が開いたままなら NG を出す（閉じるには、その Issue を Closes で結んだ新しい PR が要る）。
// 既に載っている Issue には何もしない。繋いだあとに closingIssuesReferences を読み直し、載ったかを確かめる。
// HTML コメント（<!-- … -->）とコード（``` か ~~~ のブロックと ` の中）のキーワードは数えない（GitHub も数えない）。
// Refs だけで指した開いた Issue は、マージしても閉じず、Development 欄にも載らない。その Issue に開いた sub-issue が無いか、
// 開いた sub-issue がすべてこの PR の Closes にあれば（この PR で終わりそうなら）WARN を出す。終了コードは変えない
// （作業の Issue を Refs で指すだけの PR もあるため。Closes に直すかは本文の書き手が決める）。
// 出力: OK（もう載っている）/ LINKED（繋いだ）/ NG（載らなかった）/ DRY（--dry-run で繋ぐもの）/ WARN（Refs だけで閉じない Issue）
// 終了コード: 0 すべて載った（Closes が無ければ何もせず 0）/ 1 載らなかった Issue がある / 2 引数の誤り、gh の失敗
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const NOT_PROSE = /<!--[\s\S]*?-->|^(```|~~~)[\s\S]*?^\1[^\n]*$|`[^`\n]*`/gm;
const KEYWORD =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)|([\w.-]+\/[\w.-]+)?#(\d+))/gi;
const PR_QUERY = `query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){pullRequest(number:$i){
  id number url state body closingIssuesReferences(first:50){nodes{number repository{nameWithOwner}}}}}}`;
const ISSUE_QUERY = `query($o:String!,$n:String!,$i:Int!){repository(owner:$o,name:$n){issue(number:$i){
  id state subIssues(first:50){nodes{number state repository{nameWithOwner}}}}}}`;
const REFS = /\brefs?\b:?\s+(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)|([\w.-]+\/[\w.-]+)?#(\d+))/gi;
const LINK = "mutation($i:ID!,$p:[ID!]!){addCloseIssueReferences(input:{issueId:$i,pullRequestIds:$p}){issue{number}}}";

// 本文の閉じるキーワードが指す Issue の ["owner/repo#番号"]。HTML コメントとコードの中は数えない。重なりは 1 つにする
// --expect の値を "owner/repo#番号" にする
export function normalizeRef(s, repo) {
  const m = /github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/.exec(s) ?? /^(?:([\w.-]+\/[\w.-]+))?#(\d+)$/.exec(s);
  return m ? `${m[1] ?? repo}#${m[2]}` : null;
}

export function closingRefs(body, repo) {
  const text = (body ?? "").replace(NOT_PROSE, "");
  const out = [];
  for (const m of text.matchAll(KEYWORD)) {
    const ref = m[2] ? `${m[1]}#${m[2]}` : `${m[3] ?? repo}#${m[4]}`;
    if (!out.includes(ref)) out.push(ref);
  }
  return out;
}

// 本文の Refs が指す Issue の ["owner/repo#番号"]。閉じるキーワードでも指した Issue は除く
export function refsOnly(body, repo) {
  const text = (body ?? "").replace(NOT_PROSE, "");
  const closing = closingRefs(body, repo);
  const out = [];
  for (const m of text.matchAll(REFS)) {
    const ref = m[2] ? `${m[1]}#${m[2]}` : `${m[3] ?? repo}#${m[4]}`;
    if (!closing.includes(ref) && !out.includes(ref)) out.push(ref);
  }
  return out;
}

// Refs だけの Issue が、この PR で終わりそうなのに閉じないとき、WARN を出す（終了コードは変えない）
function warnRefs(pr, repo, want) {
  let n = 0;
  for (const r of refsOnly(pr.body, repo)) {
    let issue;
    try {
      issue = issueOf(r);
    } catch (e) {
      if (!(e instanceof GraphQLError)) throw e;
      continue;
    }
    if (issue.state !== "OPEN") continue;
    const open = issue.subIssues.nodes.filter((c) => c.state === "OPEN").map((c) => `${c.repository.nameWithOwner}#${c.number}`);
    if (open.some((c) => !want.includes(c))) continue;
    const why = open.length ? "開いた sub-issue はすべてこの PR の Closes にある" : "開いた sub-issue が無い";
    const fix =
      pr.state === "MERGED"
        ? "PR はマージ済みで、Issue は開いたまま。その Issue が終わったなら、Closes で結んだ新しい PR で閉じる"
        : "この PR でその Issue が終わるなら、マージの前に本文を Closes に直す。終わらないなら、PR ごとの sub-issue を切って Closes で結ぶ";
    n++;
    console.log(`WARN ${r}: Refs だけで、マージしても閉じず、Development 欄にも載らない（${why}）。${fix}`);
  }
  return n;
}

function die(msg) {
  console.error(msg);
  process.exit(2);
}

class GraphQLError extends Error {}

// GraphQL を呼んで data を返す。soft なら、GraphQL の errors（NOT_FOUND や権限）を GraphQLError で投げ、
// 呼び手がその Issue だけを NG にして続けられるようにする。gh を呼べない、JSON が読めないときは終了コード 2 で止める
function graphql(query, vars, soft = false) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  const p = spawnSync("gh", args, { encoding: "utf8" });
  let data;
  try {
    data = JSON.parse(p.stdout || "{}");
  } catch {
    die(`NG gh api graphql: ${p.stderr?.trim() || p.stdout?.slice(0, 200)}`);
  }
  const errors = data.errors ?? [];
  if (errors.length && soft) throw new GraphQLError(errors[0].message || "GraphQL のエラー");
  if (p.status !== 0 || errors.length) die(`NG gh api graphql: ${errors[0]?.message || p.stderr?.trim() || p.error?.message}`);
  return data.data;
}

function fetchPr(repo, number) {
  const [o, n] = repo.split("/");
  const pr = graphql(PR_QUERY, { o, n, i: number }).repository?.pullRequest;
  if (!pr) die(`NG ${repo}#${number} の PR が見つからない`);
  return pr;
}

const linked = (pr) => new Set(pr.closingIssuesReferences.nodes.map((i) => `${i.repository.nameWithOwner}#${i.number}`));

function issueOf(ref) {
  const [full, num] = ref.split("#");
  const [o, n] = full.split("/");
  const issue = graphql(ISSUE_QUERY, { o, n, i: Number(num) }, true).repository?.issue;
  if (!issue) throw new GraphQLError("Issue が無い");
  return issue;
}

// マージ済みの PR。繋いでも閉じないので繋がず、Closes の Issue が閉じたかだけを見る
function checkMerged(want) {
  let bad = 0;
  for (const r of want) {
    let issue;
    try {
      issue = issueOf(r);
    } catch (e) {
      if (!(e instanceof GraphQLError)) throw e;
      bad++;
      console.log(`NG ${r}: 読めない（${e.message}）`);
      continue;
    }
    if (issue.state === "CLOSED") console.log(`OK ${r}: 閉じている`);
    else {
      bad++;
      console.log(`NG ${r}: PR はマージ済みで、Issue は開いたまま。マージのあとに Closes を足しても閉じない。この Issue を Closes で結んだ新しい PR で閉じる`);
    }
  }
  return bad ? 1 : 0;
}

function main(argv) {
  const dry = argv.includes("--dry-run");
  const at = argv.indexOf("--pr");
  const url = at >= 0 ? argv[at + 1] : null;
  const m = url && /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/.exec(url);
  if (!m) die("使い方: node link-issues.mjs --pr <PR の URL> [--dry-run]");
  const [repo, number] = [m[1], Number(m[2])];
  const expect = [];
  argv.forEach((a, i) => {
    if (a !== "--expect") return;
    const ref = normalizeRef(argv[i + 1] ?? "", repo);
    if (!ref) die(`NG --expect は Issue の URL か owner/repo#番号: ${argv[i + 1]}`);
    expect.push(ref);
  });
  const pr = fetchPr(repo, number);
  const want = closingRefs(pr.body, repo);
  const warned = warnRefs(pr, repo, want);
  // 紐づくはずの Issue が本文の Closes に無ければ、繋ぐ前に NG（本文に書くのが先。マージのあとに足しても閉じない）
  const missing = expect.filter((r) => !want.includes(r));
  for (const r of missing) console.log(`NG ${r}: 本文に Closes が無い。PR の本文に Closes ${r.startsWith(`${repo}#`) ? r.slice(repo.length) : r} を書いてから流し直す`);
  if (!want.length) {
    if (!missing.length && !warned) console.log(`${pr.url}: 本文に Closes が無い。何もしない（Issue の無い PR ならこれでよい）`);
    return missing.length ? 1 : 0;
  }
  if (pr.state === "MERGED") return checkMerged(want) || (missing.length ? 1 : 0);
  const have = linked(pr);
  const todo = want.filter((r) => !have.has(r));
  const failed = new Map();
  for (const r of want) if (have.has(r)) console.log(`OK ${r}: もう Development 欄に載っている`);
  for (const r of todo) {
    if (dry) {
      console.log(`DRY ${r}: Development 欄に繋ぐ`);
      continue;
    }
    try {
      // Issue でない番号（PR の番号など）や権限の無いリポジトリは、その Issue だけ NG にして残りを続ける
      const issue = issueOf(r);
      graphql(LINK, { i: issue.id, "p[]": pr.id }, true);
    } catch (e) {
      if (!(e instanceof GraphQLError)) throw e;
      failed.set(r, `繋げない（${e.message}）。Issue でない番号か、権限が無い`);
    }
  }
  if (dry) return 0;
  const now = linked(fetchPr(repo, number));
  let bad = 0;
  for (const r of todo) {
    if (now.has(r)) console.log(`LINKED ${r}: Development 欄に繋いだ`);
    else {
      bad++;
      console.log(`NG ${r}: ${failed.get(r) ?? "Development 欄に載らなかった"}。Issue の画面の Development から手で繋ぐ`);
    }
  }
  return bad || missing.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
