#!/usr/bin/env bash
# REPORT_DIR に現れた question・done・pr のファイル名を 1 行ずつ出す。chief がバックグラウンドの監視で動かす。
# 使い方: REPORT_DIR=<REPORT_DIR> bash watch-reports.sh
# - 現れた直後の 1 回目では出さず、次の確認（5 秒後）でもあれば出す（書いている途中のファイルを拾わないため）
# - 出したファイルは、消えるまで出し直さない。消えたら忘れるので、同じ名前でまた書かれれば、また出す
# - user-input のメッセージ（user-input.*.msg.md）は見ない。user-input がパスを chief のペインに送るため
set -u
: "${REPORT_DIR:?REPORT_DIR を指定する}"
shopt -s nullglob
interval=${WATCH_INTERVAL:-5}
seen=" "
sent=" "
while :; do
  cur=" "
  next=" "
  for f in "$REPORT_DIR"/*.question.md "$REPORT_DIR"/*.done.md "$REPORT_DIR"/*.pr.md; do
    name=${f##*/}
    cur="$cur$name "
    case "$sent" in *" $name "*) next="$next$name "; continue ;; esac
    case "$seen" in *" $name "*) echo "$name"; next="$next$name " ;; esac
  done
  seen=$cur
  sent=$next
  sleep "$interval"
done
