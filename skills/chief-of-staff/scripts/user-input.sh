#!/usr/bin/env bash
# user-input のペインで動かす中継。ユーザーが打った入力を一字も変えずにファイルに書き、そのパスを chief のペインに送る。
# LLM を使わないので、入力ごとのトークンはかからない。
# 使い方: REPORT_DIR=<REPORT_DIR> CHIEF=<chief の宛先> bash user-input.sh
#   CHIEF は、Rex なら chief の block の ID、herdr なら chief のエージェントの名前かペインの ID
# - Enter で送る。貼り付けた複数行は、続けて届いた行（1 秒以内。macOS の bash 3.2 は小数の待ち時間を使えない）を 1 つの入力にまとめる
# - 書くときは .tmp に書いてから mv する（chief が書いている途中のファイルを読まないため）
# - 送るのは 1 回だけ。送れなければエラーを出し、送り直さない（同じ入力を二度届けないため）
set -u
: "${REPORT_DIR:?REPORT_DIR を指定する}"
: "${CHIEF:?CHIEF（chief の宛先）を指定する}"
if [ -n "${REX_BLOCK:-}" ]; then
  send() { rex send -b "$CHIEF" "$1" && rex send-key -b "$CHIEF" enter; }
elif [ "${HERDR_ENV:-}" = 1 ]; then
  send() { herdr agent prompt "$CHIEF" "$1" >/dev/null; }
else
  echo "Rex か herdr のペインの中で動かす" >&2
  exit 1
fi
echo "chief への入力をどうぞ（Enter で送る。終えるときは Ctrl-D）"
while :; do
  IFS= read -r -e -p "> " line || break
  msg=$line
  while IFS= read -r -t 1 more; do
    msg="$msg"$'\n'"$more"
  done
  [ -n "${msg//[[:space:]]/}" ] || continue
  base="$REPORT_DIR/user-input.$(date +%Y%m%d-%H%M%S)"
  file="$base.msg.md"
  n=2
  while [ -e "$file" ]; do
    file="$base-$n.msg.md"
    n=$((n + 1))
  done
  printf '%s\n' "$msg" > "$file.tmp" && mv "$file.tmp" "$file"
  if send "$file を読んで。ユーザーからの入力です。"; then
    echo "chief に送りました"
  else
    echo "送れませんでした。入力は $file に残っています" >&2
  fi
done
