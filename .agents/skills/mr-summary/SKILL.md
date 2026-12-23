---
name: mr-summary
description: Draft or shorten MR/PR titles, descriptions and branch notes (中英文 MR 文案). Not code review.
---

# MR summary

**One draft covers one repository.** Re-select the target and comparison base every time. Read only the in-scope status, file summary and the diff you need; use commits and tickets only to check facts. Keep branch differences, staged and unstaged changes apart. When the user only asks to rewrite pasted text, work from that text alone and do not claim to have checked Git.

- Start from a blank draft. Use only facts from this target; do not carry over background, changes, tickets or examples from other repositories, even for the same ticket. No repository README, MR template, commit tone, convention, earlier conversation or memory sets the style; only the user's explicit request for this draft can change the format.
- If the target or comparison range is unclear, or remote freshness would change the answer, ask one question or limit the draft to the confirmed local diff. Omit motives you have no evidence for. This is read-only: no fetch, file edits or MR creation.

## Deliver

Write in Taiwan Traditional Chinese by default, or natural English when asked. Return only two copyable fenced blocks with nothing before or after them. If the user wants only the title or only the body, return just that block.

1. `text`: one line, `<type>: <action and object>`, where type is feat, fix, perf, refactor, chore or docs. Write `<type>: [ID] <summary>` only for a ticket confirmed for this change.
2. `markdown`: a flat list, one line per item, each starting with 新增, 刪除 or 修改 (Add, Remove or Change in English). State what changed, not motive, background or trigger, and do not repeat the title. No nested bullets, fixed sections, bold labels, tables, emoji, verification status or closing line.

Keep behavior-relevant setting keys, defaults, versions, units, APIs, exceptions and compatibility differences; never translate identifiers. Do not list files one by one; merge changes of the same kind into one item. When tests are part of the change, add one item such as 新增／修改…測試 without reporting test results.

Finally delete sentences that add no fact. Rewrite vague claims such as 「全面優化」「不僅…更…」, "seamlessly" or "significantly improves" as a checkable before/after difference, or delete them. Read the [examples](assets/mr-summary-template.md) only when you need one.

Before delivering, check the sanitized title and body (without the outer fences) with the prose checker: pipe plain text on stdin to `node "$config_dir/scripts/check-prose.ts"`, where `config_dir` is the directory of the linked workspace `AGENTS.md`. Never run the copy as shell commands or write it to a temp file. Hints are advisory: remove the filler and return only the final copy. If the checker cannot run safely, review by hand.
