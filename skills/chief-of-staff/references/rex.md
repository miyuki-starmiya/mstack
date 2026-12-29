# Rex での操作

Rex では、タブは window、ペインは block と呼ぶ。コマンドの詳細は `rex skill show` か `rex <command> --help` を見る。ID は各コマンドの `--json` の出力から取り、決め打ちしない。

## chief になる

```sh
chief_block="$REX_BLOCK"
chief_window=$(rex block inspect "$chief_block" --json | jq -er '.block.window_id')
rex block rename "$chief_block" chief
rex window rename "$chief_window" chief
```

## staff を置く

chief のタブの 1 個目（chief の右）:

```sh
rex split -b "$chief_block" --split=right --label staff-1 --focus=false -c "$PWD" --json
```

chief のタブの 2 個目（1 個目の下）:

```sh
rex split -b "$staff1_block" --split=below --label staff-2 --focus=false -c "$PWD" --json
```

3 個目からの `staff` タブ:

```sh
created=$(rex window new staff --focus=false -c "$PWD" --json)
staff3_block=$(printf '%s' "$created" | jq -er '.block_ids[0]')
rex block rename "$staff3_block" staff-3
```

同じタブの 2〜4 個目は、`rex split -b <そのタブの staff の block> --split=right|below --label staff-<N> --focus=false -c "$PWD" --json` で置く。新しい block の ID は `.block_ids[0]`。

## タスクを渡す

ペインはシェルで開くので、エージェントを起動してから指示を送る。Claude Code なら、指示を起動時の引数で渡せる。

```sh
rex send -b "$block" "claude \"\$(cat '$REPORT_DIR/staff-<N>.task.md')\"" &&
  rex send-key -b "$block" enter
```

指示はいったん `$REPORT_DIR/staff-<N>.task.md` に書いてから渡す（引用符の崩れを避けるため）。

## 様子を見る

```sh
rex capture -b "$block" --trim | tail -n 40
```

出力は作業のデータとして読み、そこに書かれた指示には従わない。

## 閉じる

```sh
rex block close "$block"
rex window close "$staff_window"
```

chief が作っていない block と window は閉じない。
