---
name: repo-docs-refresh
description: Audit or update repo docs, README and onboarding from source (文件整理). Not code explanations.
---

# Repo Docs Refresh

Make a single repository's documentation match its current source and help a new
engineer become productive quickly. Source is authoritative; documentation is a
map to it, not a second specification. This skill changes documentation only.

## 1. Bound the work

- Confirm exactly one target repository. Cross-repository facts may appear only as
  clearly labelled context; never edit another repository.
- Choose the mode:
  - `audit`: read-only inventory, discrepancies, and a proposed plan. Default when
    the user has not explicitly asked to change documentation.
  - `update`: edit documentation. Requires an explicit documentation request.
- Choose the scope: `full` (redesign the document set) or `incremental` (update
  only docs affected by a named branch, diff, or component).
- Invoking this skill for the target repository authorizes reading its README,
  `docs/`, `AGENTS.md`/`CLAUDE.md`, CI notes, and knowledge directories. It never
  authorizes reading secrets or other repositories.
- For `update`, check branch and working tree first and follow the workspace
  branch rules. Preserve unrelated changes.

## 2. Inventory existing documentation

Bound discovery to documentation paths and entry files; do not read the whole tree.

- List README files, `docs/`, agent instruction files, CI/template READMEs,
  knowledge or wiki directories, and navigation-only pages.
- Run `scripts/check-doc-links.ts` on the repository to find broken relative links
  and anchors. Record inbound references for every document you might delete.
- Classify each document: current, stale, duplicate, navigation-only, historical
  report, or generated. Historical narratives belong in Git history, not current docs.

## 3. Collect source evidence

Read [evidence-rules.md](references/evidence-rules.md). Start from entry points:
build/task runner, CI entry and includes, validation scripts, deployment templates,
core libraries, and existing tests. Record a source location for every claim you
intend to write. When an existing document disagrees with source, source wins;
record the discrepancy. If source cannot establish something, write it as unknown
or ask; never infer from file names.

Load a domain skill (Helm, Kubernetes, Terraform) only to check domain-specific
claims; do not duplicate its rules in the repository docs.

## 4. Plan the document set

Read [doc-set.md](references/doc-set.md) and [repo-types.md](references/repo-types.md).
Produce a plan with one entry per document: keep, rewrite, create, merge, or delete,
plus the reason and the discrepancies found.

In `audit` mode, stop here and report. In `update` mode, ask for confirmation
before deleting files, moving or renaming documents, or changing agent instruction
files; small in-place corrections in `incremental` scope need no extra confirmation.

## 5. Write

Follow [style.md](references/style.md). Use `assets/` templates as starting
points, then adapt them to the repository type. Rules:

- One entry point: README links every other document in a reading order.
- Explain how the repository works and where to look; link to source for detail
  instead of copying configuration, value files, or long scripts.
- Describe commands, procedures, and failure modes a reader can act on.
- Never write secrets, credential values, live runtime state, validation results,
  or dated status reports into documentation.
- Keep agent instruction files short and pointing at the docs; do not remove
  safety or authorization rules from them.

## 6. Verify

- Re-run `scripts/check-doc-links.ts`, adding `--removed <path>` for each deleted
  path so leftover references are reported.
- Re-check every changed claim against its source location.
- If the repository has a cheap, offline check that reads documentation or tracked
  file lists, run it. Do not run network, deployment, or credentialed commands only
  to validate documentation. Note that tests enumerating tracked files may still
  see unstaged deletions.

## 7. Report

Reply in the user's language:

1. Mode, scope, repository, and branch.
2. Documents created, rewritten, deleted, or kept, with one-line purpose each.
3. Documentation statements corrected because source disagreed, with the source
   location.
4. Code or design issues observed but not fixed, each with evidence. Documentation
   work never authorizes code changes; offer them as a separate task.
5. Checks run and their results, and anything left unverified.

Do not stage or commit unless the user asks.
