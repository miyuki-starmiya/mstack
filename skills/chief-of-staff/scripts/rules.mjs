// 状況のペイン（status-pane.mjs）と報告の表（report-tables.mjs）が同じに決める、status.json の読み方。
// 2 つで別々に書くと、ペインと報告で「作業中」と「レビュー待ち」が食い違うため、ここにだけ書く（rules.test.mjs）。

export const WORKING = new Set(["作業中", "質問中"]);

// PR の URL をそろえる（/files や末尾の / を外す）。PR でなければ null
export const prUrl = (u) => /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.exec(u ?? "")?.[0] ?? null;

// この PR に積む作業をしている staff（status.json の staff の pr がその PR で、state が作業中か質問中）。いなければ undefined。
// いるあいだは、GitHub の状態がレビュー待ちでも「作業中（staff-N）」と出し、ユーザーにレビューを頼まない
export function workerOf(status, url) {
  const u = prUrl(url);
  if (!u) return undefined;
  return (status.staff ?? []).find((s) => WORKING.has(s.state) && prUrl(s.pr) === u);
}

// このユーザタスクが、作業中の staff の PR に関わるか（pr か、見に行く所のどれかがその PR）。関わるなら、その staff。
// 質問は、作業中でもすぐユーザーに聞くので、関わらないとみなす
export function busyWith(status, task) {
  if (task.kind === "質問") return undefined;
  const urls = [task.pr, ...[task.source ?? []].flat()].filter(Boolean);
  for (const u of urls) {
    const w = workerOf(status, u);
    if (w) return w;
  }
  return undefined;
}
