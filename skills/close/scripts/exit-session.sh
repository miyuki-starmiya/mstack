#!/bin/bash
# Find the claude process that owns this shell and send it SIGTERM after a delay,
# so the final reply is rendered before the session ends.
set -euo pipefail
delay="${1:-1}"
pid=$$
while [ "$pid" -gt 1 ]; do
  comm=$(ps -o comm= -p "$pid" | xargs basename 2>/dev/null || true)
  if [ "$comm" = "claude" ]; then
    nohup bash -c "sleep $delay; kill -TERM $pid" >/dev/null 2>&1 &
    disown
    echo "claude pid $pid will exit in ${delay}s"
    exit 0
  fi
  pid=$(ps -o ppid= -p "$pid" | tr -d ' ')
done
echo "claude process not found; type /exit manually" >&2
exit 1
