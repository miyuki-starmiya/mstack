#!/usr/bin/env bash
# PR スタックの状態を、PR ごとに 1 行（URL と状態）で出す。chief が報告の前に 1 回だけ呼ぶ。
# 使い方: bash pr-status.sh <PR の URL>...
# 状態: draft / レビュー待ち / 変更を求められた / 承認済み / マージ済み / 閉じた / 読めない
# レビューの要らないリポジトリでは reviewDecision が空なので、開いた PR はレビュー待ちと出す
set -u
[ $# -gt 0 ] || { echo "使い方: $0 <PR の URL>..." >&2; exit 2; }
for url in "$@"; do
  state=$(gh pr view "$url" --json state,isDraft,reviewDecision --jq '
    if .state == "MERGED" then "マージ済み"
    elif .state == "CLOSED" then "閉じた"
    elif .isDraft then "draft"
    elif .reviewDecision == "CHANGES_REQUESTED" then "変更を求められた"
    elif .reviewDecision == "APPROVED" then "承認済み"
    else "レビュー待ち" end' 2>/dev/null) || state="読めない"
  printf '%s\t%s\n' "$url" "$state"
done
