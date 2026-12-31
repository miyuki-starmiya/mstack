// 状況のペイン（status-pane.mjs）の表示の部品。端末にも gh にも依らないので、format.test.mjs で確かめる。
// 表示の幅。全角は 2 桁
export function charWidth(cp) {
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
export function fit(line, cols) {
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

// staff の行の、エージェント・モデル・effort。例: 「agy · Gemini Neon · high」。status.json の値で、無ければ「?」。
// 置き場所（左上など）は出さない。ペインの名前（staff-1 など）で分かるため
export function staffAgent(s) {
  return [s.agent, s.model, s.effort].map((v) => v || "?").join(" · ");
}
