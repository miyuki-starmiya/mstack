// PR と worktree の状態を gh と git で読む。pr-status.mjs と status-pane.mjs が使う。Node の標準だけで書く。
// コマンドは引数の配列で渡し、シェルを通さない。
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

// コマンドの標準出力を返す。失敗したら null
export async function out(cmd, args, cwd) {
  try {
    const { stdout } = await run(cmd, args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    return stdout;
  } catch {
    return null;
  }
}

async function json(cmd, args, cwd) {
  const s = await out(cmd, args, cwd);
  if (s === null) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// https://github.com/<owner>/<repo>/pull/<n> から owner/repo を取る
export function repoOfUrl(url) {
  const m = /github\.com\/([^/]+\/[^/]+)\/pull\/\d+/.exec(url);
  return m ? m[1] : null;
}

const defaultBranches = new Map();
export async function defaultBranch(repo) {
  if (!defaultBranches.has(repo)) {
    const r = await json("gh", ["repo", "view", repo, "--json", "defaultBranchRef"]);
    defaultBranches.set(repo, r?.defaultBranchRef?.name ?? "main");
  }
  return defaultBranches.get(repo);
}

// 状態の言葉。レビューの要らないリポジトリでは reviewDecision が空なので、開いた PR はレビュー待ちとする
export function stateLabel(pr) {
  if (!pr) return "読めない";
  if (pr.state === "MERGED") return "マージ済み";
  if (pr.state === "CLOSED") return "閉じた";
  if (pr.isDraft) return "draft";
  if (pr.reviewDecision === "CHANGES_REQUESTED") return "変更を求められた";
  if (pr.reviewDecision === "APPROVED") return "承認済み";
  return "レビュー待ち";
}

// PR を 1 本読む。base が既定のブランチでなければ（積んだ PR）、base のブランチの PR がマージ済みかも調べる。
// 下がマージされたあと、上の base を既定のブランチに付け替えずにマージすると、中身が既定のブランチに入らないため
// 開いた PR は、base との衝突（mergeable）も読む。状態の言葉（レビュー待ちなど）は reviewDecision だけで決まり、
// 衝突していてもレビュー待ちと出る。衝突した PR をユーザーにレビューとマージを頼まないよう、別に読む
// mergeable が UNKNOWN のときは、GitHub がまだ判定していない（読むと判定が始まる）。次に読むときに分かる
// 開いた PR が本文で Issue を Refs で指すだけで、閉じるキーワード（Closes・Fixes・Resolves）が 1 本も無ければ、refsOnly に印を付ける。
// マージしても Issue が閉じず、Development 欄にも載らないため。この PR で Issue が終わるなら、マージの前に本文を Closes に直させる
const REFS = /\brefs?\b:?\s+(?:https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+|(?:[\w.-]+\/[\w.-]+)?#\d+)/i;
const NOT_PROSE = /<!--[\s\S]*?-->|^(```|~~~)[\s\S]*?^\1[^\n]*$|`[^`\n]*`/gm;
const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+(?:https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+|(?:[\w.-]+\/[\w.-]+)?#\d+)/i;
export function refsWithoutClosing(pr) {
  const text = (pr.body ?? "").replace(NOT_PROSE, "");
  return REFS.test(text) && !CLOSING.test(text);
}

export async function readPr(url) {
  const pr = await json("gh", ["pr", "view", url, "--json", "number,title,state,isDraft,reviewDecision,baseRefName,headRefName,headRefOid,mergeable,body"]);
  const repo = repoOfUrl(url);
  const info = { url, repo, pr, state: stateLabel(pr), base: null, retarget: null, conflict: false, mergeUnknown: false, refsOnly: false };
  if (!pr || !repo) return info;
  if (pr.state === "OPEN") {
    info.conflict = pr.mergeable === "CONFLICTING";
    info.mergeUnknown = pr.mergeable === "UNKNOWN";
    info.refsOnly = refsWithoutClosing(pr);
  }
  const main = await defaultBranch(repo);
  if (pr.baseRefName !== main) {
    info.base = pr.baseRefName;
    if (pr.state === "OPEN") {
      const below = await json("gh", ["pr", "list", "-R", repo, "--head", pr.baseRefName, "--state", "merged", "--json", "number,url", "--limit", "1"]);
      if (below?.length) info.retarget = { number: below[0].number, url: below[0].url, to: main };
    }
  }
  return info;
}

// リポジトリの worktree と、それぞれの未コミット・未 push の数
export async function readWorktrees(repoDir) {
  const list = await out("git", ["worktree", "list", "--porcelain"], repoDir);
  if (list === null) return null;
  const trees = [];
  let cur = null;
  for (const line of list.split("\n")) {
    if (line.startsWith("worktree ")) {
      cur = { path: line.slice(9), branch: null, head: null, bare: false, detached: false };
      trees.push(cur);
    } else if (cur && line.startsWith("branch refs/heads/")) cur.branch = line.slice(18);
    else if (cur && line.startsWith("HEAD ")) cur.head = line.slice(5);
    else if (cur && line === "bare") cur.bare = true;
    else if (cur && line === "detached") cur.detached = true;
  }
  await Promise.all(
    trees.map(async (t, i) => {
      t.main = i === 0;
      if (t.bare) return;
      const status = await out("git", ["status", "--porcelain"], t.path);
      t.missing = status === null;
      t.uncommitted = status === null ? null : status.split("\n").filter(Boolean).length;
      // どのリモートにも無いコミットの数。upstream が消えたあと（マージしてブランチを消したあと）でも数えられる
      const ahead = await out("git", ["rev-list", "--count", "HEAD", "--not", "--remotes"], t.path);
      t.unpushed = ahead === null ? null : Number(ahead.trim());
      // push 先のブランチ。upstream があればその名前、無ければ手元のブランチの名前とみなす（PR を探すのにも使う）
      // 手元の名前と push 先の名前が違うと、同じ PR のブランチを別の名前で持つことになり、取り違えのもとになる
      const up = t.branch ? await out("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], t.path) : null;
      t.upstream = up ? up.trim() : null;
      t.remoteBranch = t.upstream ? t.upstream.replace(/^[^/]+\//, "") : t.branch;
      // push 先より遅れているコミットの数。fetch はしない（同じリポジトリのほかの worktree からの push は、手元の origin の参照も進めるので数えられる）
      const behind = t.remoteBranch ? await out("git", ["rev-list", "--count", `HEAD..refs/remotes/origin/${t.remoteBranch}`], t.path) : null;
      t.behind = behind === null ? null : Number(behind.trim());
    }),
  );
  const stash = await out("git", ["stash", "list"], repoDir);
  const remote = await out("git", ["remote", "get-url", "origin"], repoDir);
  const slug = remote ? /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?\s*$/.exec(remote.trim())?.[1] ?? null : null;
  return { repoDir, slug, trees, stash: stash === null ? null : stash.split("\n").filter(Boolean).length };
}

// ブランチの、いちばん新しい PR（開いている、マージ済み、閉じた）
export async function prOfBranch(slug, branch) {
  const list = await json("gh", ["pr", "list", "-R", slug, "--head", branch, "--state", "all", "--json", "number,state,url", "--limit", "1"]);
  return list?.[0] ?? null;
}
