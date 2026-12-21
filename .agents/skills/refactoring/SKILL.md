---
name: refactoring
description: Preserve behavior while restructuring code (重構、抽取函式、去重). Not new features or fixes.
---

# Change structure, preserve behavior

1. Name the specific maintenance problem and the behavior that must remain
   stable. Inspect callers, tests, exported types, serialized output, errors,
   side effects and ordering. Separate any proposed bug fix from the refactor.
2. Establish a baseline with safe focused tests. If coverage is weak and
   edits are authorized, capture current behavior at a public seam before
   changing internals. Choose examples that distinguish the old branches.
3. For advice only, describe a sequence and stop. For authorized edits, make
   one coherent transformation at a time. Keep public adapters when callers
   cannot migrate together. Extract shared logic only when the reasons to
   change match, not just because code looks alike.
4. Recheck after each material step. Compare outputs, exceptions and side
   effects on the same inputs; check import cycles and downstream builds
   after moves. Don't rewrite expected results to hide a semantic change.
5. Review the diff for unrelated formatting or dependency churn. Report what
   became simpler, how equivalence was checked and what remains unproven.
   If preserving behavior conflicts with the goal, clarify before breaking it.
