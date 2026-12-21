---
name: code-review
description: Read-only diff/PR review or explicitly scoped repository audit (程式碼審查、整庫稽核). Not release readiness, MR wording or fixes.
---

# Review code

Use a diff by default for a change review. Only audit the whole repository
when requested. For an audit, map entry points, then prioritize high-impact
paths such as writes, retries and shared state. Trace one concrete failure
through callers, persistence and tests before reporting it. Sample by risk,
name omitted areas and never infer full coverage from a search.
Check maintenance costs separately: before recommending removal, rule out
dynamic registration, generated consumers and public compatibility. Prefer
a small consolidation with a regression case over speculative redesign.
For audits skip base comparisons and report existing defects as such.

## Change review and common reporting

1. Establish the requested target and base. Distinguish staged, unstaged and
   untracked changes. For a branch review use the confirmed comparison point;
   don't guess a remote base, fetch or switch branches. If a base is missing,
   state the limited scope or ask when the comparison is essential.
2. Inspect the diff in context, including callers, tests and affected contracts.
   Trace a realistic input through each risky change. Compare old and new
   behavior; distinguish introduced defects from pre-existing issues.
3. Prioritize wrong results, data loss, authorization regressions, compatibility,
   failure handling and concurrency. Check performance only where the path and
   scale support the concern. Avoid style preferences and hypothetical findings.
4. Validate using static evidence or safe isolated checks that leave the
   workspace unchanged. No edits, staging, publishing review comments, live
   probes or deployments. For release readiness use pre-deploy-code-review;
   for a requested fix treat implementation as a separate authorized step.
5. Lead with findings ordered by impact. Give file:line, trigger, observed or
   deduced consequence, and the smallest correction or regression case.
   Separate questions and coverage gaps from defects. If none are supported,
   say so and name the reviewed scope and verification limits.
