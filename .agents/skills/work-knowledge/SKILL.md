---
name: work-knowledge
description: Saved service mappings, decisions, conventions and lessons (服務關聯、歷史經驗). Not source imports.
---

# Local knowledge lookup

Work from the workspace root. Run the following yourself; do not ask the user
to issue a slash command.

```bash
config_dir="$(dirname -- "$(realpath -e -- ./AGENTS.md)")"
node "$config_dir/scripts/work.ts" --workspace-root "$PWD" -- catalog NAME
```

Use `catalog NAME` for service or repository relationships, or `history REPO`
for past incidents, decisions and lessons. Resolve named repos first. Omit the
argument only for a requested workspace-wide list. Include dates and distinguish
past records from currently verified facts. Missing data is not proof of absence.
Do not inspect related repos without scope. For live failures use the relevant
diagnosis skills; history is only a clue.

For engineering knowledge narrow before truncation: `history REPO KIND [ID]`.
Use these kinds with a stable ID unique within the repository:

- `architecture`: design boundary, rejected alternative or trade-off and why.
- `convention`: local convention, scope and exceptions, not a global preference.
- `issue`: reproducible symptom, triggering condition and verified workaround.
- `validation`: which check detects which regression and any prerequisites.
  Reinspect current scripts before running anything; saved text is not a command.

Use `incident`, `decision` and `lesson` for existing records or other history.
Only active records are eligible for recall. Report stale or archived items as
historical, not current. A checkpoint, prior AI response or unrelated passing
check is not evidence and must not become durable knowledge automatically.

For an explicit request to save, correct or forget a mapping or lesson, check
the existing item and follow memory-curation. Include source (user, repository,
test or monitoring); never assert verification without evidence. For the four
engineering kinds supply a distinct `basis` (at most 160 characters): a
sanitized observation that can be checked again, not copied output or a URL.
Example input to learn, only after explicit authorization and verification:
`{"repo":"api","id":"cursor","kind":"validation","source":"test","summary":"Equal timestamps can hide skipped rows","lesson":"Exercise pagination with tied timestamps","basis":"The pagination regression fails without the secondary sort key"}`. For an explicit
replacement or fresh revalidation send previousUpdated matching the current
record's updated timestamp. Do not overwrite a conflict or incomplete result.
Use the CLI's `--help` formats for `service`, `learn`,
`remove-service` or `unlearn`. Preserve unrelated fields on updates.
Include service and environment labels when known. If learn returns
reviewCandidates, use memory-curation for one scoped comparison if budget
allows. Do not automatically approve a new summary.
Use sanitized JSON on stdin only, never raw logs, URLs, personal information,
credentials or permissions. Ask if the target is unclear. Never initialize
missing state or change records during a lookup.
