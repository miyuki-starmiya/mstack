#!/usr/bin/env bash
# REPORT_DIR に question・done・pr のファイルが現れるまで待ち、現れたファイルの名前を 1 行ずつ出して終わる。
# chief がバックグラウンドの Bash（Claude Code なら run_in_background）で動かし、終わった知らせで報告を読む。
# 読んだファイルを消してから、また動かす。消さずに動かすと、すぐに同じ名前を出して終わる。
# 使い方: REPORT_DIR=<REPORT_DIR> bash wait-reports.sh
# - 現れた直後の 1 回目では出さず、次の確認でもあれば出す（書いている途中のファイルを拾わないため）
# - 同じ確認で見つかったファイルは、まとめて出す
# - user-input のメッセージ（user-input.*.msg.md）は見ない。user-input がパスを chief のペインに送るため
set -u
: "${REPORT_DIR:?REPORT_DIR を指定する}"
shopt -s nullglob
interval=${WAIT_INTERVAL:-3}
seen=" "
while :; do
  cur=" "
  ready=""
  for f in "$REPORT_DIR"/*.question.md "$REPORT_DIR"/*.done.md "$REPORT_DIR"/*.pr.md; do
    name=${f##*/}
    cur="$cur$name "
    case "$seen" in *" $name "*) ready="$ready$name"$'\n' ;; esac
  done
  if [ -n "$ready" ]; then
    printf '%s' "$ready"
    exit 0
  fi
  seen=$cur
  sleep "$interval"
done
