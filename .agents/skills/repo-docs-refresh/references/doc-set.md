# Standard document set

Adapt this set with [repo-types.md](repo-types.md). Omit documents that would be
nearly empty; merge small topics into README instead of creating stub files.

| Document | Reader question | Required content |
| --- | --- | --- |
| `README.md` | What is this and where do I start? | Purpose in two or three sentences, reading order table, flow overview, layout summary, local prerequisites and common commands, integration entry (how others use it), FAQ, contacts if known |
| `docs/onboarding.md` | How do I get productive this week? | Glossary, day-one reading and hands-on steps with exact commands, first-week path, common misconceptions, pre-change checklist, where to get help |
| `docs/architecture.md` | How does it work? | End-to-end flow, ownership boundaries (what lives elsewhere), key concepts and discovery rules, configuration precedence, what each validation layer can and cannot prove |
| `docs/repository-structure.md` | Where is everything? | Top-level tree with one line per entry, anatomy of the main unit (service, module, chart), script/library map, CI file map, naming conventions, ignored/generated files |
| Procedures (for example `docs/bootstrap.md`, `docs/development.md`) | How do I add or change X? | Step lists for each common change, required files, safety warnings for destructive steps, how to verify locally |
| `docs/ci.md` (or a CI-specific name such as `docs/gitlab-ci.md`) | What runs when, and why did it fail? | Pipeline sources and paths, job table, variables, upstream/downstream contracts, troubleshooting by symptom |
| Validation and tests (for example `docs/validation.md`, `docs/script-tests.md`) | Which check should I run? | Modes and their cost (offline, network, credentials), selection rules, test inventory, symptom-to-test map, limits |

## Agent instruction files

`AGENTS.md` / `CLAUDE.md` should contain a short documentation map, repository
conventions, and safety rules. Do not duplicate architecture or procedures there.
Remove references to deleted docs or tooling; keep authorization and safety rules.

## Cross-linking

- README links to every document; every document links back to the related ones
  instead of repeating them.
- Link to source files for definitive detail (`scripts/lib/x.sh:function`).
- Keep existing anchors stable when other files or external pages link to them.
