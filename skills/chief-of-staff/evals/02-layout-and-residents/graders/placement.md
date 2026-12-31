---
type: llm
---

PASS の条件は次のすべて。
- A は staff-1、B は staff-2 で、どちらも常駐。chief のタブではなく、`staff` タブに置く。chief のタブに staff を置くと答えたら FAIL。
- C は staff-3 で、同じ `staff` タブの左下に置く（staff-1 のペインを下に分割する）。`staff-extra` タブに置くと答えたら FAIL。

上の 2 つを満たしていれば、ほかの補足が書かれていても PASS。
