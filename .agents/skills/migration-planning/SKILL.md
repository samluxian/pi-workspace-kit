---
name: migration-planning
description: Read-only staged migration, cutover and rollback plans (遷移規劃). Not routine package bumps.
---

# Plan a reversible transition

1. Identify source and target states, affected readers and writers, supported
   versions and owners. Establish acceptable downtime, data loss and rollback
   window. Mark missing constraints rather than inventing thresholds.
2. Build a compatibility matrix for mixed old/new components and data.
   Identify the first step after which an old binary cannot safely read new
   writes. Distinguish reverting code from restoring or reconciling data.
3. Sequence preparation, compatible expansion, migration, cutover and cleanup
   where applicable. For data movement specify checkpoints, idempotent retry,
   reconciliation, handling concurrent writes and what happens on interruption.
   Avoid dual writes unless their divergence and recovery are addressed.
4. For each phase name prerequisites, owner role, observable success criteria,
   stop conditions and a recovery path. Include a rehearsal with synthetic
   data, restore verification and a fallback for irreversible conversions.
5. Deliver an ordered plan with go/no-go gates. Defer destructive cleanup
   until old consumers are demonstrably retired and the recovery window closes.
   Never deploy, switch traffic, apply migrations or write runbooks as part of
   planning. Flag unresolved dependencies without accessing unapproved repos.
