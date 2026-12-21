# Evidence rules

## Sources, in order of authority

1. Executable source: scripts, templates, CI configuration, build files, code.
2. Tests that exercise that source (they show intended behavior and edge cases).
3. Configuration declarations (values, manifests, declarations) as data, not prose.
4. Existing documentation and comments: prior context only; verify before reuse.
5. User statements: authoritative for purpose and intent, not for current behavior.

Git history and closed MRs explain why something changed. They do not prove current
behavior; recheck the current source.

## Claim checklist

For every statement you write, you should be able to name:

- the file (and function, job, or template) that implements it;
- the default value and where it is set;
- the conditions under which it does not apply (rules, gates, opt-outs).

Typical high-risk claims to verify explicitly:

- whether a CI template waits for a downstream pipeline or only creates it;
- which variables a template actually forwards or reads (names differ easily);
- hardcoded lists (environments, fleets, project names) versus discovered ones;
- precedence and load order of configuration layers;
- which files are generated, ignored, or must not be committed;
- what a validation command checks, needs (network, credentials), and skips.

## Handling discrepancies

- Documentation disagrees with source: correct the documentation and list the
  correction in the report with the source location.
- Source behavior looks wrong or limiting: document the current behavior accurately,
  and report it as an observed issue. Do not change code.
- Two sources disagree (for example a template and a script that should match):
  document both locations and report the drift.
- Evidence is missing: say "unknown" or ask one short question.

## Content that must not be documented

- Secret values, tokens, private keys, credential payloads, signed URLs.
- Live state: current replicas, pipeline outcomes, test pass counts, dates of runs.
- Whole configuration files or long script bodies copied into prose.
- Speculative rationale that no source, comment, commit, or user statement supports.

## Deleting documents

Before deleting a document or directory:

1. Search tracked files for references to its path (docs, agent files, scripts,
   tests, CI).
2. Decide whether each referencing file needs an update or the reference can go.
3. Pass the path to `check-doc-links.ts --removed` after deletion.

Historical documents may be deleted when their content remains in Git history and
no current procedure depends on them.
