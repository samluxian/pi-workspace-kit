---
name: feature-development
description: Implement behavior, APIs, CLI or UI (新增功能). Not design-only or pure restructuring.
---

# Deliver a bounded change

1. Translate the request into observable outcomes: inputs, expected result,
   failure behavior and what must stay unchanged. For structural changes only,
   use refactoring. Clarify only a consequential ambiguity that local evidence
   cannot resolve. A design discussion is not edit authorization.
2. Find an analogous implementation, the actual entry point, downstream
   consumers and relevant tests. Identify public boundaries such as serialized
   data, options, error types and defaults. Check backward compatibility before
   changing a contract. Don't silently migrate data or modify another repo.
3. Choose the smallest complete path from input to output. Reuse existing
   abstractions and validation. Keep failure handling consistent; consider
   partial writes and repeated requests where the change has side effects.
   Avoid new dependencies, unrelated rewrites and speculative extension points.
4. Cover the acceptance cases using project conventions. For changed
   interfaces check both the producer and an actual consumer.
5. Run focused tests and relevant build, type or lint checks. Inspect the final
   diff for accidental public changes or generated noise. Report what callers
   can now do, what was verified and any compatibility or rollout constraint.
   Implementation does not authorize deployment.
