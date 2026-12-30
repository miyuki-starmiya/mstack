#!/usr/bin/env node
// Find the claude process that owns this script and send it SIGTERM after a delay,
// so the final reply is rendered before the session ends.
// Usage: node exit-session.mjs [delay seconds, default 1]
import { execFileSync, spawn } from "node:child_process";
import { basename } from "node:path";

const delay = Number(process.argv[2] ?? 1);
if (!Number.isFinite(delay) || delay < 0) {
  console.error("delay must be a number of seconds");
  process.exit(2);
}

// Returns [command name, parent pid] of pid, or null when ps cannot read it.
function info(pid) {
  try {
    const out = execFileSync("ps", ["-o", "ppid=", "-o", "comm=", "-p", String(pid)], { encoding: "utf8" }).trim();
    const m = /^(\d+)\s+(.*)$/.exec(out);
    return m ? [basename(m[2].trim()), Number(m[1])] : null;
  } catch {
    return null;
  }
}

let pid = process.pid;
while (process.platform !== "win32" && pid > 1) {
  const found = info(pid);
  if (!found) break;
  const [comm, ppid] = found;
  if (comm === "claude") {
    // A detached Node process waits and sends the signal, so this script can return first.
    spawn(process.execPath, ["-e", `setTimeout(() => { try { process.kill(${pid}, "SIGTERM"); } catch {} }, ${delay * 1000});`], {
      detached: true,
      stdio: "ignore",
    }).unref();
    console.log(`claude pid ${pid} will exit in ${delay}s`);
    process.exit(0);
  }
  pid = ppid;
}
console.error("claude process not found; type /exit manually");
process.exit(1);
