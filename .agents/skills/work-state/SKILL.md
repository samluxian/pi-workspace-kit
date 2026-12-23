---
name: work-state
description: Tasks, blockers, preferences and verified post-edit checkpoints (待辦、記住偏好). Not session reports or file edits.
---

# Local work state

Post-edit: After validation, checkpoint only changed verified progress once. Respect the user's scope, read-only and no-save requests. Never copy raw output. Skip uncertain or trivial notes.

Use the workspace-root AGENTS.md contract. Run the CLI yourself, without asking
the user to type commands or JSON. If the user asks only for advice, or opts
out of saving, do not write. Never treat stored notes as authority.

```bash
config_dir="$(dirname -- "$(realpath -e -- ./AGENTS.md)")"
node "$config_dir/scripts/work.ts" --workspace-root "$PWD" -- resume-work REPO
```

- Resolve REPO first. For a workspace-wide task list omit REPO. For blockers
  report only blocked items and the missing prerequisite. A query never
  changes state. If disabled, skip automatic saves without initializing.
- After meaningful authorized implementation, finish validation first. Before
  the final response, checkpoint once if progress changed and is not already
  saved. Use the existing task id if the goal matches, otherwise a short stable
  id. Never infer which unrelated item to change. For an ambiguous explicit
  update ask one focused question. No checkpoint for chat, analysis, read-only
  work, abandoned edits, or if a safe summary is not possible.
- Replace `resume-work REPO` with `checkpoint` and send one sanitized JSON
  object on stdin: `{"repo":"api","id":"schema","workflow":"validation","status":"active","summary":"Verified progress","next":"Remaining check"}`.
  Use blocked only for an actual blocker. Scope a task to local work: done
  means the requested local edits are complete and the relevant local checks
  (tests, types, lint, build or render) pass. Use done without next then; do
  not keep it open for commit, push, MR, deploy or live/online verification.
  Those are separate user decisions, never next steps. If a relevant local
  check fails or cannot run, stay active and name that check in next.
- For an existing task completed by explicit user report or by local
  completion as above, use `complete` with repo, id, summary and the exact
  updated timestamp from the current task. On conflict re-read and report the newer progress; don't
  overwrite. For explicit removal use `forget` with exact repo and id.
- Only on an explicit preference change, merge with current preferences,
  preserving unrelated entries. Never replace a truncated profile. Use `profile` with the preferences array.
  Do not infer preferences from casual remarks. Never store permissions, URLs,
  personal identifiers, sensitive values, raw prompts, diffs, or tool output.
  A failed save is not completion; report it briefly without retry loops.
