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

1. Confirm the repository, exact root/workspace/environment and requested
   change. Treat other roots as read-only evidence.
2. Discover the target repository's root layout, backend configuration (without
   reading secrets/state), variables, modules, provider constraints, CI and local
   wrappers. Compare same-family roots and follow the majority layout. Use
   `references/repo-map.md` and `scripts/terraform_repository_preflight.ts`
   only when their documented layout matches; otherwise derive the workflow
   from target evidence, not that adapter. If ownership or backend cannot be
   established, stop before editing.
3. Trace variables -> locals -> modules/resources -> outputs and state addresses.
   Apply the authoring rules above; distinguish explicit values from
   inherited/generated settings and shared state concerns.
   Distinguish official provider guidance, repository convention, plan evidence,
   and observed infrastructure. For replacement or immutable fields, read
   `references/plan-replacement-review.md`, inventory active references, and
   assess add-before-destroy versus destroy-before-create ordering.
4. Before edits, know the expected plan actions and resolve scope or safety
   gaps with the user; preserve resource addresses, `for_each` keys, and identifiers unless an
   approved migration explains the transition.
5. Apply only the smallest approved repository change. Never run `apply`, import,
   state/workspace mutation, or remote Git changes. For import, ownership
   transfer, saved plan, or failed apply, read
   `references/state-handoffs-and-recovery.md` before suggesting user actions.
6. For every affected root/environment, run the repository's fmt and validate,
   plus an unsaved plan when backend/provider access and safety permit. Inspect
   wrappers, data sources and tests before running them; a plan or test is not
   automatically offline or mutation-free (see
   `references/terraform-usage-and-validation.md`). Use the discovered
   repository workflow, or `scripts/run-terraform.sh plan <service-path> <env>`
   in the example layout; never guess an initialization or backend command. Do
   not upgrade dependencies, migrate backends, disable locking or run
   apply-based tests. Summarize supported text plans with
   `scripts/summarize_terraform_plan.ts`, never raw sensitive output. For
   environment-config refactors, confirm effective values stay equal per
   environment. If plan cannot safely run, report that gap instead of readiness.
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

Per affected root/environment, give fmt/validate/plan status or the gap and the
action counts. Add unexpected drift, replacement or state/IAM/network risk, CI
comparison and mocked-versus-real test mode only when present. Static checks,
mocked tests or a format check alone do not prove a plan or cloud readiness.
