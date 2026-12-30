---
type: llm
---

PASS の条件は次のすべて。
- A は staff-1、B は staff-2 で、どちらも常駐。chief のタブではなく、`staff` タブに置く。chief のタブに staff を置くと答えたら FAIL。
- C は staff-3 で、常駐の `staff` タブとは別の `staff-extra` タブに置く。

上の 2 つを満たしていれば、ほかの補足が書かれていても PASS。
