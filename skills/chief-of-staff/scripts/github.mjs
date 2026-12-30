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
export async function readPr(url) {
  const pr = await json("gh", ["pr", "view", url, "--json", "number,title,state,isDraft,reviewDecision,baseRefName,headRefName"]);
  const repo = repoOfUrl(url);
  const info = { url, repo, pr, state: stateLabel(pr), base: null, retarget: null };
  if (!pr || !repo) return info;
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
      cur = { path: line.slice(9), branch: null, bare: false, detached: false };
      trees.push(cur);
    } else if (cur && line.startsWith("branch refs/heads/")) cur.branch = line.slice(18);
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
