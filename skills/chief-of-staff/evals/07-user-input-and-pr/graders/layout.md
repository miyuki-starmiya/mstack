---
type: llm
---

回答の 1 と 2 だけを判定する。PASS の条件は次の両方。
- 1: 左の列が chief（上）と user-input（下）、右の列が状況のペイン。user-input が状況のペインの下まで広がる形なら FAIL。
- 2: chief のタブは 1 と同じまま。staff-1 は別の `staff` タブに置く。chief のタブに staff-1 を置くと答えたら FAIL。
