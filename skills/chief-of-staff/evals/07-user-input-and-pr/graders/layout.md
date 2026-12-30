---
type: llm
---

回答の 1 と 2 だけを判定する。PASS の条件は次の両方。
- 1: chief の下に user-input のペインがある（staff はまだいない）。
- 2: 左の列が chief（上）と user-input（下）、右に staff-1。user-input が staff-1 の下まで広がる形なら FAIL。
