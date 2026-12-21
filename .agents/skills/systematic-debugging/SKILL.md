---
name: systematic-debugging
description: Diagnose local bugs, CI/build and test failures (除錯). Fix only on request. Not live incidents.
---

# Isolate a failure

1. Establish the expected contract from the request, callers and tests.
   Record the smallest failing input, observed result and relevant environment
   differences. Distinguish a broken harness or missing prerequisite from an
   assertion failure. Never request raw secrets or unsanitized logs.
2. Reproduce with the narrowest safe local command. Inspect setup and hooks
   before running it. For diagnosis only, keep source and fixtures unchanged.
   If reproduction would touch live services, use isolated evidence or report
   the precise gap; do not switch to live investigation on your own.
3. Trace backwards from the symptom to the first incorrect value or decision.
   Compare a passing case. For competing causes, pick a check whose result
   distinguishes them. Change one variable at a time. For intermittent failures
   check ordering, shared state, clock and seed; bound retries.
4. If asked only why, report the cause, supporting evidence and proposed fix.
   If authorized to fix, capture the regression before changing production
   code where feasible, fix the earliest violated invariant and rerun the
   reproducer plus adjacent cases. Don't mask errors, skip tests or add retries
   merely to get green.
5. Separate confirmed cause from hypothesis. Report observed before/after
   behavior, remaining uncertainty and any blocked verification.
