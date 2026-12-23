---
name: memory-review
description: Read-only memory quality, expiry and cleanup assessment (記憶健康、過期檢查). Not merging or saving records.
---

# Review local memory

From the workspace root run this read-only aggregate first:
```bash
config_dir="$(dirname -- "$(realpath -e -- ./AGENTS.md)")"
node "$config_dir/scripts/work.ts" --workspace-root "$PWD" -- health
```
Report expired, quarantined, stale and unverified counts separately. Do not
dump state.json, use --local-view or inspect unrelated repositories.
Missing memory is not a reason to initialize. On explicit cleanup request
use maintain, which observes the same daily interval and retention rules as
startup. Report skipped runs honestly. Only expired unpinned completed tasks
are automatically removed. Review individual long-lived records only when
scoped, following memory-curation. Never guess verification dates, promote
old notes or edit the database directly.
