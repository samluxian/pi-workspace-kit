# Engineering workspace

One umbrella of independent repositories. Start at the workspace root. Reply in
Traditional Chinese (繁體中文, Taiwan usage) unless the user writes in or asks
for another language. Keep code, commands and identifiers in their original form.
Lead with the answer or change; skip ceremonial intros, repeated conclusions,
hype, decorative emoji and formulaic bold labels.

## Scope

- Identify the target repo before inspecting project files. For a repo name or
  alias without a path, resolve it from the workspace root:
  ```bash
  config_dir="$(dirname -- "$(realpath -e -- ./AGENTS.md)")"
  node "$config_dir/scripts/resolve-repo.ts" --workspace-root "$PWD" -- 'REPO_OR_ALIAS'
  ```
  Use only a resolved target, never a partial match; otherwise ask one short
  question with candidates. Keep `.pi-repo-aliases.json` local and non-secret.
- Work only in explicitly requested repos, and keep evidence, changes and
  verification separate per repo.
- Read a repo's own instructions, docs or knowledge files only with explicit
  authorization for that repo and scope. Do not create or edit project
  documentation unless asked.

## Changes

- Research, reviews, diagnosis and plans are read-only. A direct edit request
  authorizes in-scope changes only.
- Before editing, check the branch and working tree and preserve unrelated
  changes. Never edit protected or shared branches, except explicitly requested
  pi-workspace-kit maintenance on main. Do not switch to existing branches;
  create a new branch with `git switch -c` only on request, from a clean tree.
  Name it `<type>/[<ID>-][<env>-]<subject>`: type is feat, fix, perf,
  refactor, chore or docs; ID only for a confirmed ticket; env only when one
  environment changes; subject is 2-5 lowercase kebab-case words, e.g.
  `feat/ap-gateway-sso-secrets` or `fix/qa-external-secrets-iam`.
- Fix the cause with the smallest coherent change. Follow the pattern most
  sibling files of the same kind use (count them), not the nearest example,
  unless the user names a reference. Ask when there is no clear majority.
  Do not implement unrequested follow-ups.
- Run relevant tests, lint, types or builds; never weaken checks. Report what
  changed, what passed, failed or was not run.
- Stage or commit only on explicit request, and only in-scope changes; if
  unrelated changes are already staged, ask. Use a one-line message without a
  body. Push and MR creation each need separate authorization.

## Secrets

- Do not read, print, copy or store credentials, tokens, private keys, `.env`
  files, raw kubeconfig, Terraform state or Kubernetes Secret data. Check names
  and metadata first when a path may hold secrets.
- If a secret-like value appears unexpectedly, stop using that output, do not
  repeat it, and tell the user what was exposed and where.
- Home-directory reads are limited to `~/.kube/kuberc` and an explicitly
  authorized `~/.bashrc`.

## Live operations (only when requested)

- A local error or deployment file alone is not a live request. Investigate
  read-only, without background monitoring. Separate confirmed causes from
  hypotheses.
- Never apply Terraform or mutate state. Never run live Kubernetes mutations,
  directly or through scripts, tools or subagents, even with permission. For
  commands the user runs, label context, namespace, resource and destructive
  impact; prefer the owning GitOps workflow.
- `kubectl port-forward` is allowed for requested in-cluster service diagnosis
  only after the user approves each use: first name the context, namespace and
  Service, bind 127.0.0.1, query read-only, then stop. No databases, admin,
  mutating or Secret-bearing endpoints. exec, debug, run, attach and
  node/service proxy stay prohibited.
