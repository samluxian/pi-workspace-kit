# Writing style

## Language

- Write prose in 台灣繁體中文 by default. If the user asks for another language,
  or the repository's maintained docs are consistently in another language, follow
  that and state the choice in the report.
- Keep code, commands, paths, file names, variable and configuration keys, job
  names, resource names, URLs, and error messages exactly as in source.
- Use the repository's existing terms for its concepts (for example `fleet`, `pair`,
  `marker`) and define them once in the onboarding glossary.

## Structure

- Lead each document with one or two sentences on what it covers and who should
  read it, then link related documents.
- Prefer tables for inventories, mappings, and comparisons; numbered lists for
  procedures; short paragraphs for explanations.
- Put warnings about destructive or irreversible effects next to the step that
  causes them, not at the end.
- Keep each document focused; split when a document serves two different readers.

## Commands and examples

- Show commands that work from the repository root, with realistic arguments
  taken from the repository (an existing service name rather than `foo`).
- State prerequisites (tools, versions, access) before commands that need them,
  and say when a command needs network or credentials.
- Examples must use placeholders for anything sensitive.

## Maintenance hints

- Avoid dates, counts, and status that will go stale; describe how to find them.
- When behavior is defined in one source file, name that file so maintainers know
  what to update together.
