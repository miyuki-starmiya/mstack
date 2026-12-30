#!/usr/bin/env node
// 評価のワークスペース（cwd）に、いまの設計のファイルを置く。scaffold.sh から呼ばれる
import { mkdirSync, writeFileSync } from "node:fs";

mkdirSync("docs", { recursive: true });
writeFileSync(
  "docs/design.md",
  "# Current design\nA cron job on one VM polls MySQL every minute and sends reminder emails.\n",
);
writeFileSync("README.md", "See docs/design.md for how reminders work.\n");
