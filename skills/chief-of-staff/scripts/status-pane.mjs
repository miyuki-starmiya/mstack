#!/usr/bin/env node
// chief のタブの右の列に常に置く「状況のペイン」。数秒ごとに描き直す。Node の標準だけで動く（macOS、Linux、WSL）。
// 使い方: REPORT_DIR=<REPORT_DIR> node status-pane.mjs
//   STATUS_INTERVAL（秒、既定 5）: status.json と git（手元だけ）を読み直す間隔
//   STATUS_GH_INTERVAL（秒、既定 600）: gh で PR を読み直す、ゆるい間隔
// gh（GitHub の API）は、status.json の updated_at が変わったとき（chief が報告するたびに書き直す）と、
// PR や repos の顔ぶれが変わったときに読む。そのほかは STATUS_GH_INTERVAL ごとだけ。
// 1 回で PR ごとに 1〜2 回、worktree のブランチごとに 1 回 gh を呼ぶので、1 分ごとだと 1 時間に千回を超え、
// staff の gh と同じ枠（1 時間 5000）を食うため。
//
// 出すもの（chief の報告の表と同じ中身。元のデータは chief が書く REPORT_DIR/status.json。形は assets/status.json）:
//   staff ごとの状態と担当のタスク（REPORT_DIR に未読の question・done・pr があれば添える）、順番待ちのタスク
//   PR スタック（status.json の順。状態と base は gh で読む。マージ済み・閉じたものは表に出さず、外す印だけ出す）
//   ユーザタスク（status.json のものと、付け替えが要る積んだ PR）
//   worktree（status.json の repos の git worktree list。未コミット・未 push の数と、紐づく PR。マージ済みで何も残っていなければ「消してよい」。
//     開いた PR のブランチを 2 か所で持っている、push 先より遅れた古い写し、手元のブランチ名が PR のブランチ名と違う、も出す）
// 差分そのものは出さない。キーは受け取らない（Ctrl+C で終わる）。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { defaultBranch, prOfBranch, readPr, readWorktrees } from "./github.mjs";

const reportDir = process.env.REPORT_DIR;
if (!reportDir) {
  console.error("REPORT_DIR を指定する");
  process.exit(2);
}
const interval = Number(process.env.STATUS_INTERVAL || 5) * 1000;
const ghInterval = Number(process.env.STATUS_GH_INTERVAL || 600) * 1000;
const ghRetry = 60_000; // 読めなかった PR を読み直すまで
const statusFile = join(reportDir, "status.json");
const home = homedir();
const tilde = (p) => (p.startsWith(home) ? `~${p.slice(home.length)}` : p);

// 表示の幅。全角は 2 桁
function charWidth(cp) {
  if (cp < 0x20) return 0;
  const wide =
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd);
  return wide ? 2 : 1;
}
// 色とリンクの列を除いて幅を数え、cols を超える分を … で切る（切るときは、開いたリンクを閉じる）
function fit(line, cols) {
  let w = 0;
  let outStr = "";
  for (const part of line.split(/(\x1b\[[0-9;]*m|\x1b\]8;;[^\x1b]*\x1b\\)/)) {
    if (part.startsWith("\x1b")) {
      outStr += part;
      continue;
    }
    for (const ch of part) {
      const cw = charWidth(ch.codePointAt(0));
      if (w + cw > cols - 1) return `${outStr}…\x1b]8;;\x1b\\\x1b[0m`;
      outStr += ch;
      w += cw;
    }
  }
  return outStr;
}

// 色の決まり: 色を付けるのは、ユーザーが手を動かすものだけ（SKILL.md の「状況のペイン」）。
//   黄（act）: ユーザーが見て決める・進める。レビュー待ち、承認済み（マージ待ち）、質問中、消してよい worktree
//   赤（danger）: このまま進めると中身が失われるか、取り違える。付け替え要、衝突あり（レビューもマージもできない）、
//     同じ PR のブランチを 2 か所で持つ worktree、push 先より遅れた古い写し（どちらも push の拒否や取り違えのもと）
//   水色に下線（linkStyle）: リンク（PR の番号、見に行く所の URL）。状態ではなく、クリックできる印
//   色なし: ユーザタスクの節（節そのものがユーザーのすることなので、色で分ける要が無い）と、staff や chief の番のもの（作業中、待機、draft、変更を求められた、未コミット、未読の報告）。薄く（dim）するだけ
// NO_COLOR が設定されていれば、色も太字・薄字も付けない（https://no-color.org/）
const plain = Boolean(process.env.NO_COLOR);
const sgr = (code) => (s) => (plain ? s : `\x1b[${code}m${s}\x1b[0m`);
const bold = sgr("1");
const dim = sgr("2");
const act = sgr("33");
const danger = sgr("1;31");
const linkStyle = sgr("4;36"); // リンクは水色（シアン）に下線。状態の色とは別に、番号や URL の文字だけに付ける
// PR の番号を、クリックで開けるリンク（OSC 8）にする。STATUS_PLAIN_LINKS が設定されていれば、URL をそのまま出す
const plainLinks = Boolean(process.env.STATUS_PLAIN_LINKS);
const link = (url, text) => (plainLinks ? `${text} ${linkStyle(url)}` : `\x1b]8;;${url}\x1b\\${linkStyle(text)}\x1b]8;;\x1b\\`);
const userStates = new Set(["レビュー待ち", "承認済み"]);
// 見に行く所。URL はリンクにし、github.com とオーナーを省いて短く見せる（literary-arts#157/files）。パスはファイル名#節を先に出す
const source = (s) =>
  /^https?:\/\//.test(s)
    ? link(s, s.replace(/^https:\/\/github\.com\/[^/]+\//, "").replace(/\/(pull|issues)\//, "#"))
    : `${basename(s)}  ${dim(tilde(s.replace(/#.*$/, "")).replace(/\/[^/]*$/, "/"))}`; // ファイル名と節を先に、ディレクトリを後に（幅が足りないときに切れるのはディレクトリ）
const time = (d) => d.toTimeString().slice(0, 8);

let status = null;
let statusError = null;
let statusMtime = 0;
let prs = new Map(); // url → readPr の結果
let worktrees = []; // readWorktrees の結果
let branchPrs = new Map(); // slug#branch → PR
let defaults = new Map(); // slug → 既定のブランチ
let ghAt = null;
let lastGh = 0;
let ghKey = null; // gh を読んだときの updated_at と、PR・repos の顔ぶれ

function readStatus() {
  if (!existsSync(statusFile)) {
    status = null;
    statusError = null;
    return;
  }
  const m = statSync(statusFile).mtimeMs;
  if (m === statusMtime) return;
  try {
    status = JSON.parse(readFileSync(statusFile, "utf8"));
    statusError = null;
    statusMtime = m;
  } catch (e) {
    statusError = `status.json を読めない（${e.message}）。前に読めた中身を出している`;
  }
}

async function refreshGit() {
  const repos = status?.repos ?? [];
  // repos に同じリポジトリの worktree が重なって入っても、リポジトリを 1 回だけ出す。git worktree list の先頭（元の作業ツリー）は、
  // どの worktree で読んでも同じなので、それで重ねる。重ねないと、同じ worktree を「ほか」と数え、「ほかでも持つ」を誤って出す
  const seen = new Set();
  worktrees = (await Promise.all(repos.map(readWorktrees))).filter((r) => {
    const key = r?.trees[0]?.path ?? r?.repoDir;
    if (!r || seen.has(key)) return false;
    seen.add(key);
    r.repoDir = key; // 見出しは、worktree のパスが入っていても元の作業ツリーで出す
    return true;
  });
}

async function refreshGh() {
  const urls = (status?.prs ?? []).map((p) => p.url);
  // 読めなかった PR は、前に読めた結果を残し、1 分後に読み直す（gh が一時的に失敗しても表が崩れないように）
  const fresh = await Promise.all(urls.map(readPr));
  let failed = false;
  prs = new Map(
    fresh.map((i) => {
      if (i.pr) return [i.url, i];
      failed = true;
      return [i.url, prs.get(i.url) ?? i];
    }),
  );
  if (failed) lastGh = Date.now() - ghInterval + ghRetry;
  const slugs = [...new Set(worktrees.map((r) => r.slug).filter(Boolean))];
  defaults = new Map(await Promise.all(slugs.map(async (slug) => [slug, await defaultBranch(slug)])));
  // 元の作業ツリーも、既定のブランチ以外にいれば、そのブランチの PR を読む（マージ済みなら main に戻してよいと出すため）
  // PR は push 先のブランチの名前で探す（手元の名前が違っても、upstream があれば見つかる）
  const pairs = worktrees.flatMap((r) =>
    r.slug ? r.trees.filter((t) => t.remoteBranch && (!t.main || t.branch !== defaults.get(r.slug))).map((t) => [r.slug, t.remoteBranch]) : [],
  );
  const found = await Promise.all(pairs.map(([slug, b]) => prOfBranch(slug, b)));
  branchPrs = new Map(pairs.map(([slug, b], i) => [`${slug}#${b}`, found[i]]));
  ghAt = new Date();
}

// REPORT_DIR に、まだ chief が読んでいない報告があるか
function unread(name) {
  let files = [];
  try {
    files = readdirSync(reportDir);
  } catch {
    return [];
  }
  const marks = [];
  if (files.includes(`${name}.question.md`)) marks.push("質問が未読");
  if (files.includes(`${name}.done.md`)) marks.push("done が未読");
  if (files.some((f) => f.startsWith(`${name}.`) && f.endsWith(".pr.md"))) marks.push("pr が未読");
  return marks;
}

// 3 つの節（staff、PR スタック、ユーザタスク）の行の形をそろえる: 右寄せの番号「 1.」の後ろに中身、補足は下の行に字下げ
const item = (k, text) => `  ${String(k).padStart(2)}. ${text}`;
const sub = (text) => `      ${text}`;

function lines() {
  const L = [];
  const updated = status?.updated_at ? `status.json ${status.updated_at}` : "status.json まだ無し";
  L.push(`${bold("chief の状況")}  ${dim(`${time(new Date())} 描画 / ${updated} / gh ${ghAt ? time(ghAt) : "-"}`)}`);
  if (statusError) L.push(statusError);
  if (!status) {
    L.push("", dim(`chief が ${tilde(statusFile)} を書くと、ここに出る`));
    return L;
  }

  L.push("", bold("■ staff"));
  let m = 0;
  for (const s of status.staff ?? []) {
    const marks = unread(s.name);
    const state = s.state === "質問中" ? act(s.state) : s.state === "待機" ? dim(s.state) : (s.state ?? "?");
    // 置く場所は番号で決まる（1 つのタブに 4 人、左上 → 右上 → 左下 → 右下）。どのペインかを探しやすくするため、タブと一緒に出す
    const n = Number(/^staff-(\d+)$/.exec(s.name ?? "")?.[1]);
    const place = n >= 1 ? ["左上", "右上", "左下", "右下"][(n - 1) % 4] : "";
    const where = [s.tab, place, s.agent].filter(Boolean).join("・"); // agent は起動のコマンドの名前（ccy、agy など）
    L.push(item(++m, `${s.name}  ${state}${marks.length ? `  ${dim(marks.join("・"))}` : ""}${where ? dim(`  [${where}]`) : ""}`));
    if (s.task) L.push(sub(s.task));
  }
  if (!(status.staff ?? []).length) L.push(dim("  なし"));
  for (const w of status.waiting ?? []) L.push(`  ${dim("待ち:")} ${w.task}${w.for ? dim(`（${w.for}）`) : ""}`); // 番号の行の補足に見えないよう、節の字下げに置く

  const stack = status.prs ?? [];
  L.push("", bold("■ PR スタック"));
  let n = 0;
  const retargets = [];
  for (const p of stack) {
    const i = prs.get(p.url);
    const num = link(p.url, i?.pr?.number ? `#${i.pr.number}` : p.url);
    const repo = i?.repo ? i.repo.split("/")[1] : "";
    if (i && ["マージ済み", "閉じた"].includes(i.state)) continue;
    n++;
    // staff がこの PR に積む作業をしているあいだは、レビューに出さない（作業のあとにレビューのやり直しになるため）
    const worker = (status.staff ?? []).find((s) => s.pr === p.url && ["作業中", "質問中"].includes(s.state));
    // 衝突している PR は、レビュー待ちと出さない（ユーザーにレビューとマージを頼ませないため。staff が解く）
    const state = !i
      ? dim("読み中")
      : worker && i.pr?.state === "OPEN"
        ? `作業中（${worker.name}）`
        : i.conflict
          ? danger(`衝突あり（${i.pr.baseRefName}）`)
          : userStates.has(i.state)
            ? act(i.state)
            : i.state;
    L.push(item(n, `${num}  ${state}  ${p.staff ?? ""}`));
    if (i?.conflict && worker) L.push(sub(danger(`衝突あり: base の ${i.pr.baseRefName} と衝突`)));
    if (i?.mergeUnknown) L.push(sub(dim("衝突: 判定中")));
    if (i?.refsOnly) L.push(sub(danger("Closes なし（Refs だけ。マージしても Issue は閉じない）")));
    L.push(sub(dim([repo, p.unit].filter(Boolean).join("  "))));
    if (i?.base) L.push(sub(dim(`base: ${i.base}`)));
    if (i?.retarget) {
      L.push(sub(danger(`付け替え要: base の #${i.retarget.number} はマージ済み。base を ${i.retarget.to} にしてからマージ`)));
      retargets.push({ url: p.url, text: `${num} の base を ${i.retarget.to} に付け替える（#${i.retarget.number} がマージ済み）` });
    }
  }
  if (n === 0) L.push(dim("  なし"));
  const gone = stack.filter((p) => ["マージ済み", "閉じた"].includes(prs.get(p.url)?.state));
  for (const p of gone) {
    const i = prs.get(p.url);
    L.push(`  ${dim(`${i.state}:`)} ${link(p.url, `#${i.pr.number}`)} ${dim("（chief が表から外す）")}`);
  }

  const tasks = status.user_tasks ?? [];
  L.push("", bold("■ ユーザタスク"));
  // ユーザタスクの節は、どれもユーザーがすることなので色を付けない
  let k = 0; // 番号を付ける（PR スタックと同じく右寄せ）
  // staff が作業中か質問中の PR に関わるユーザタスク（見に行く所がその PR）は、まだユーザーのすることではない。
  // chief が載せてしまっても、ユーザーが書きかけの PR をレビューやマージしないよう、薄字にして待つと出す（その staff の question は除く）
  const working = (status.staff ?? []).filter((s) => s.pr && ["作業中", "質問中"].includes(s.state));
  const prOf = (u) => /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.exec(u ?? "")?.[0];
  for (const t of tasks) {
    const src0 = [t.source ?? []].flat().filter(Boolean);
    const busy = t.kind !== "質問" && working.find((w) => src0.some((x) => prOf(x) === prOf(w.pr)));
    if (busy) {
      L.push(item(++k, dim(`${t.what}（${busy.name} が作業中。done のあとに載せる）`)));
      continue;
    }
    L.push(`${item(++k, t.what)}${t.staff || t.kind ? dim(`（${[t.staff, t.kind].filter(Boolean).join("・")}）`) : ""}`);
    const src = [t.source ?? []].flat().filter(Boolean);
    // 1 つずつ行を分ける（パスは長く、並べると幅に収まらないため）
    if (!src.length) L.push(sub(dim("見る所: （未記入。chief が足す）")));
    for (const x of src) L.push(sub(`${dim("→")} ${source(x)}`));
  }
  for (const r of retargets) {
    L.push(item(++k, `${r.text}${dim("（積んだ PR の扱い）")}`));
    L.push(sub(`${dim("→")} ${source(r.url)}`));
  }
  if (tasks.length + retargets.length === 0) L.push(dim("  なし"));

  L.push("", bold("■ worktree"));
  if (!worktrees.length) L.push(dim(status.repos?.length ? "  読み中" : "  status.json に repos が無い"));
  const stacked = new Set([...prs.values()].filter((i) => i.pr?.state === "OPEN" && i.base).map((i) => `${i.repo}#${i.base}`));
  // worktree ごとに、どの開いた PR のブランチを持っているか。push 先の名前で合うか、HEAD が PR の先頭と同じなら持っているとみなす
  // （upstream を付けずに git push origin <手元>:<PR のブランチ> で積むと、名前では分からないため）
  const openPrs = [...prs.values()].filter((i) => i.pr?.state === "OPEN");
  const holds = new Map(); // `${slug}#${PR のブランチ}` → その PR のブランチを持つ worktree
  const claim = new Map(); // tree → { pr, renamed }
  for (const r of worktrees) {
    for (const t of r.trees) {
      if (t.bare || t.missing) continue;
      const byName = openPrs.find((i) => i.repo === r.slug && i.pr.headRefName === t.remoteBranch);
      const bySha = byName ?? openPrs.find((i) => i.repo === r.slug && t.head && i.pr.headRefOid === t.head);
      if (!bySha) continue;
      claim.set(t, { pr: bySha, renamed: t.branch !== bySha.pr.headRefName });
      const key = `${r.slug}#${bySha.pr.headRefName}`;
      holds.set(key, [...(holds.get(key) ?? []), t]);
    }
  }
  for (const r of worktrees) {
    L.push(`  ${tilde(r.repoDir)}${r.stash ? `  stash ${r.stash}` : ""}`);
    for (const t of r.trees) {
      if (t.bare) continue;
      if (t.missing) {
        L.push(`    ${basename(t.path)}  読めない（ディレクトリが無い？）`);
        continue;
      }
      const dirty = t.uncommitted || t.unpushed;
      const st = dirty ? `未コミット ${t.uncommitted}・未 push ${t.unpushed}` : "";
      const pr = r.slug && t.remoteBranch ? branchPrs.get(`${r.slug}#${t.remoteBranch}`) : null;
      let prText = pr ? `PR ${link(pr.url, `#${pr.number}`)} ${pr.state === "MERGED" ? "マージ済み" : pr.state === "CLOSED" ? "閉じた" : "open"}` : "";
      const def = defaults.get(r.slug);
      if (t.main) prText = [dim("元の作業ツリー"), t.branch !== def ? prText : ""].filter(Boolean).join("  ");
      let verdict = "";
      if (t.main && def && t.branch !== def && pr?.state === "MERGED") {
        // 元の作業ツリーは消せないので、既定のブランチに戻す。ほかの worktree が既定のブランチを使っていれば戻せない
        if (dirty) verdict = "マージ済みだが残りあり（staff が確かめる）";
        else if (r.trees.some((o) => o !== t && o.branch === def)) verdict = dim(`ほかの worktree が ${def} を使っている（戻せない）`);
        else verdict = act(`${def} に戻してよい`);
      } else if (!t.main && pr?.state === "MERGED") {
        if (dirty) verdict = "マージ済みだが残りあり（staff が確かめる）";
        else if (stacked.has(`${r.slug}#${t.branch}`)) verdict = dim("上に開いた PR あり（消さない）");
        else verdict = act("消してよい");
      }
      // 開いた PR のブランチの写しの気づき。同じブランチを 2 か所で持つと、古いほうから push して拒まれたり、古いほうを読んで取り違えたりする
      const c = claim.get(t);
      const warn = [];
      if (c) {
        const others = (holds.get(`${r.slug}#${c.pr.pr.headRefName}`) ?? []).filter((o) => o !== t);
        if (others.length) warn.push(danger(`#${c.pr.pr.number} のブランチをほかでも持つ（${others.map((o) => basename(o.path)).join("、")}）`));
        if (c.renamed) warn.push(`手元のブランチ名が PR と違う（PR は ${c.pr.pr.headRefName}）`);
      }
      if (!t.main && t.behind > 0 && !dirty) warn.push(danger(`push 先より ${t.behind} 遅れ（古い写し？使っていなければ消す）`));
      if (!prText && c) prText = `PR ${link(c.pr.url, `#${c.pr.pr.number}`)} open`;
      // 結論（消してよい、残りがある、気づき）を先に置く。幅が足りないときに、切れるのはブランチの名前のほうにするため
      L.push(`    ${[basename(t.path), verdict, ...warn, st, prText, dim(t.branch ?? "(detached)")].filter(Boolean).join("  ")}`);
    }
  }
  return L;
}

function draw() {
  const cols = process.stdout.columns || 80;
  const rows = process.stdout.rows || 40;
  const L = lines().map((l) => fit(l, cols));
  const shown = L.length > rows ? [...L.slice(0, rows - 1), dim(`…（あと ${L.length - rows + 1} 行。ペインを広げると出る）`)] : L;
  process.stdout.write(`\x1b[H${shown.map((l) => `${l}\x1b[K`).join("\r\n")}\x1b[J`);
}

let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    readStatus();
    await refreshGit();
    const key = JSON.stringify([status?.updated_at ?? null, (status?.prs ?? []).map((p) => p.url), status?.repos ?? []]);
    if (key !== ghKey || Date.now() - lastGh >= ghInterval) {
      ghKey = key;
      lastGh = Date.now();
      draw();
      await refreshGh();
    }
  } finally {
    busy = false;
  }
  draw();
}

process.stdout.write("\x1b[?25l\x1b[2J");
const restore = () => process.stdout.write("\x1b[?25h\x1b[0m\r\n");
process.on("exit", restore);
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
process.stdout.on("resize", draw);
draw();
await tick();
setInterval(tick, interval);
