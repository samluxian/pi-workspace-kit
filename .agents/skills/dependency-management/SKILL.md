---
name: dependency-management
description: Assess or upgrade packages and lockfiles (套件升級、版本衝突), not service mappings.
---

# Control dependency changes

1. Identify the owning manifest, workspace boundaries, runtime, package manager
   and lockfile. Check the actual resolved version and the chain introducing
   it. Distinguish direct, transitive, peer, runtime and development dependencies.
2. Establish the reason for changing and the smallest compatible target.
   Check language/runtime constraints, peer ranges, breaking changes and
   affected call sites using available authoritative evidence. Never assume
   the newest release or claim a fix from a version range alone.
3. Assessment is read-only. For authorized upgrades, inspect package-manager
   hooks and network requirements first. Use the project's pinned tooling and
   targeted resolution. Do not force conflicts, disable integrity checks,
   hand-edit generated lockfiles or run untrusted install scripts.
4. Review the manifest and resolved graph together. Investigate unrelated
   version churn, registry changes or new native builds. If resolution is
   blocked, report the incomplete lockfile state instead of fabricating entries.
5. Verify the resolved versions, affected imports, relevant tests and build.
   Report residual compatibility risks and how to restore the prior pair of
   manifest and lockfile without overwriting unrelated edits. No publishing.
