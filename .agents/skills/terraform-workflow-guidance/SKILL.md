---
name: terraform-workflow-guidance
description: Terraform configuration, ownership, validation and planning. Never apply or mutate state.
---

# Terraform Workflow Guidance

Use evidence-first, plan-first Terraform practice in a user-identified repository.
Cloud and remote state remain read-only. Do not assume one repository's root,
backend, CI, language, or helper conventions apply to another.

## Authoring Rules

Before editing or reviewing environment configuration, repeated resources,
imports, or locals, read [`references/authoring-rules.md`](references/authoring-rules.md).
The non-negotiable core:

- Each environment owns explicit configuration. Never use dev or any other
  environment as template, default, fallback, or inheritance source; missing
  environments or settings fail clearly. Keep secrets out of committed `.tfvars`.
- Like resources use one `for_each` block with stable, meaningful keys. Imports
  cover only a reviewed, fixed set of existing objects.
- Name complex or security-sensitive expressions with locals; never use locals
  for cross-environment inheritance.
- Configuration-only and readability refactors preserve effective values,
  resource addresses, `for_each` keys, and identifiers for every affected
  environment, and keep the plan gate below.

## Flow

1. Confirm task type, repository, branch/status, exact root/workspace/environment,
   source ownership, state/backend owner, provider and available non-secret
   validation path. For requested edits, require a branch allowed by the workspace
   contract and exact owned files; its repository-specific exceptions apply only
   within their stated scope. Treat other roots as read-only evidence.
2. Discover the target repository's root layout, backend configuration (without
   reading secrets/state), variables, modules, provider constraints, CI and local
   wrappers. Compare the closest same-family root. Use `references/repo-map.md`
   and `scripts/terraform_repository_preflight.ts` only when their documented
   layout matches; otherwise derive the workflow from target evidence, not that
   adapter. If ownership or backend cannot be established, stop before editing.
3. Trace variables -> locals -> modules/resources -> outputs and state addresses.
   Apply the authoring rules above; distinguish explicit values from
   inherited/generated settings and shared state concerns.
   Distinguish official provider guidance, repository convention, plan evidence,
   and observed infrastructure. For replacement or immutable fields, read
   `references/plan-replacement-review.md`, inventory active references, and
   assess add-before-destroy versus destroy-before-create ordering.
4. Before edits, identify exact files, expected plan actions, drift, IAM/network/
   state risk, compatibility, and validation. Resolve scope/safety gaps with the
   user; preserve resource addresses, `for_each` keys, and identifiers unless an
   approved migration explains the transition.
5. Apply only the smallest approved repository change. Never run `apply`, import,
   state/workspace mutation, or remote Git changes. For import, ownership
   transfer, saved plan, or failed apply, read
   `references/state-handoffs-and-recovery.md` before suggesting user actions.
6. For every affected root/environment, run repository-appropriate fmt and
   validate plus an unsaved plan when backend/provider access and safety permit.
   Read `references/terraform-usage-and-validation.md` for command semantics,
   initialization side effects, version locks, and test safety. Inspect wrappers,
   data sources, and test runs before execution; never assume a plan or test is
   offline or mutation-free. Do not upgrade dependencies, migrate backends,
   disable locking, or run apply-based tests as validation.
   In the example layout adapter, use the repository's
   `scripts/run-terraform.sh plan <service-path> <env>` helper. Else use the
   discovered repository workflow; never guess an initialization or backend
   command. Use `scripts/summarize_terraform_plan.ts` for supported text plans.
   Record addresses, action order, warnings/errors, add/change/destroy/replace
   counts, unknown values, and unexpected drift, not raw sensitive output.
   For environment-config changes, also report value-equivalence and isolation
   checks for every affected environment, including any unresolved implicit
   defaults or external input overrides. If plan cannot safely run, report the
   validation gap; do not claim readiness.
7. When an MR/pipeline identifier is supplied, inspect its actual CI plan
   read-only. Compare status, commit SHA and plan actions to local evidence;
   never trigger/retry a job, approve, merge, or apply.

## References and tools

The flow names the step that reads each file. Load the rest only when relevant:

| When the task involves | Read or run |
|---|---|
| Environment configuration, repeated resources, imports or locals | `references/authoring-rules.md` |
| Module design, configuration cleanup, Terraform/Helm/GitOps boundaries | `references/configuration-and-ownership.md` |
| Command semantics, initialization side effects, version locks, sensitive values, tests | `references/terraform-usage-and-validation.md` |
| Replacement or immutable fields | `references/plan-replacement-review.md` |
| Import, ownership transfer, saved plan or failed apply | `references/state-handoffs-and-recovery.md` |
| Google Cloud resources | `references/google-cloud-terraform-best-practices.md` |
| IAM changes | `references/iam-review-checklist.md` |
| Firewall or network rules | `references/firewall-review-checklist.md` |
| Basic plan interpretation | `references/beginner-runbook.md`; its Google Cloud Storage retirement procedure applies only to that resource and layout |
| The documented example layout | `references/repo-map.md`, `scripts/terraform_repository_preflight.ts` |
| Supported text plan output | `scripts/summarize_terraform_plan.ts` |

When consolidating modules, reuse implementation without weakening explicit
environment inputs; preserve addresses, ownership and the per-environment plan
gate. Do not move resources between controllers as an incidental deduplication
step. Treat Google recommendations as a comparison baseline, not permission to
replace an established repository workflow or backend. Follow the target
repository's documentation language conventions.

## Stop Conditions

Stop on unresolved root/workspace/backend/state owner, missing access, active or
unexplained state lock, partial apply, credential request, unexpected destruction
or replacement, broad IAM, or a plan beyond approved scope. Do not retry
state-lock or authentication failures. Never save plan files or print sensitive
state, plan output, credentials, or secrets.

## Domain Reporting

Name each affected root/environment, fmt/validate/plan status or gap, action
counts, unexpected drift, unknowns, replacement/state/IAM/network risk, and
CI comparison when available. Name validation/test modes and whether providers
were mocked or real; static checks and mocked tests do not prove cloud readiness.
A successful format check alone is not a plan.
