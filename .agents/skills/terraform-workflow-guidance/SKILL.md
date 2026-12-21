---
name: terraform-workflow-guidance
description: Terraform configuration, ownership, validation and planning. Never apply or mutate state.
---

# Terraform Workflow Guidance

Use evidence-first, plan-first Terraform practice in a user-identified repository.
Cloud and remote state remain read-only. Do not assume one repository's root,
backend, CI, language, or helper conventions apply to another.

## Independent Environment Configuration

Each environment must own an explicit configuration. Do not use dev (or any
other environment) as the template, default, fallback, or inheritance source for
another environment. During investigation, identify this coupling; during an
authorized edit, remove it only within the agreed resource/root scope.

- Set environment-specific resource values in each root's `terraform.tfvars`
  by default. If the repository already uses another explicit input source
  (such as named `.tfvars` files or an environment map in `vars.tf`), follow its
  established workflow rather than introducing a second source of truth. Each
  environment must show its own resource membership, names, endpoints, sizing,
  health checks, timeouts, and other applicable settings. Keep secrets in the
  established secret input path, not in committed `.tfvars`.
- Do not generate another environment with string replacement, prefix/suffix
  rewriting, `merge` over an environment baseline, missing-key fallback to dev,
  or mutable shared defaults for environment-specific values. Repeated values
  across environment entries are intentional; do not deduplicate them into
  cross-environment inheritance. Resolve effective optional defaults explicitly
  when they otherwise hide or couple environment-specific settings.
- Locals select the requested environment's configuration directly. Missing
  environments or required settings must fail clearly rather than silently
  selecting another environment. List environment-only resources in that
  environment's entry instead of deriving membership from dev.
- Shared modules and genuinely environment-independent implementation may remain
  shared; they must accept explicit environment inputs, not infer them from dev.
  Configuration independence does not require separate repositories, branches,
  roots, or a state migration, and does not authorize CI gates or rollout changes.
- For a configuration-only refactor, preserve each environment's effective values,
  resource addresses, `for_each` keys, and identifiers. Verify before/after values
  for every affected environment and check that changing one environment's input
  leaves the others unchanged. Use isolated local evaluation or existing safe
  tests where possible; this supplements, never replaces, the plan gate below.
  Separate config does not prove separate state or deployed isolation.

## Maintainable Resource Authoring (Default Template)

Apply this pattern to new Terraform code and in-scope refactors across resource
families, not only IAM and firewall. See the worked examples in
[`references/configuration-and-ownership.md`](references/configuration-and-ownership.md#maintainable-resource-template).

- Keep desired values in the environment input file, typed inputs in
  `variables.tf`, resource logic in `.tf`, and one-time adoption in `imports.tf`.
  Group inputs by what an operator reviews: one firewall rule per logical key,
  one human account per key with its roles underneath, one bucket or service
  per key, and so on. Keep human IAM distinct from workload identity ownership;
  verify the existing boundary before proposing a new root or state.
- Use one resource block with `for_each` for a collection of like resources.
  Use stable, meaningful keys known at plan time, not list positions, mutable
  settings, or provider-generated IDs. A singleton or a resource with a
  distinct lifecycle can stay explicit. Use `dynamic` only for nested blocks
  whose number or values must come from inputs.
- Expand operator-friendly inputs into provider instances in locals only when
  needed. Keep provider semantics intact (for example, use a per-grant IAM
  member rather than replacing a role binding to simplify the input shape).
  Reuse implementation through a focused module when justified; do not copy
  another environment's values or add a wrapper for every resource.
- An `import` collection must cover only the reviewed, existing objects. Use
  explicit imports or a fixed allowlist keyed by the destination instances;
  do not make the entire growing desired collection an import list. A newly
  configured key outside that list must plan a normal create, not an import.
- Treat address changes separately from style. If an address was never bound,
  update its import destination after checking state ownership. For an existing
  same-state binding, preserve the address or use a reviewed `moved` block.
  Cross-state ownership changes require the handoff procedure. Do not infer
  state ownership from source filenames, and do not widen the edit for style.

## Locals for Readability

Prefer meaningful `locals` within the authorized edit scope, following repository
conventions. Keep resource blocks focused on resource intent rather than dense
expressions; do not refactor unrelated resources just to adopt this style.

- Use locals for explicit environment configuration selection, complex expressions,
  filtered/indexed collections for `for_each`, and genuinely shared derived values.
  Name intermediate results by their domain meaning, especially IAM, network,
  and deployment conditions. A single-use local is worthwhile when its name makes
  a complex or security-sensitive expression easier to review.
- Separate inputs (`variable`), internal configuration/calculations (`local`),
  managed objects (`resource`), and externally exposed results (`output`). Locals
  are named expressions, not mutable variables, and do not create resources.
- Define each environment explicitly and select it directly; do not use locals
  to introduce cross-environment inheritance or fallback. Preserve independent
  environment configuration as required above.
- Keep short, obvious single-use values inline. Avoid extracting every resource
  argument or creating layers of aliases that add navigation without meaning.
- Place locals near related resources. Use `locals.tf` when substantial shared
  configuration merits a separate file under repository conventions. Multiple
  locals blocks share one module namespace; declaration order does not control
  evaluation, and names must remain unique within the module.
- For readability-only changes, preserve effective values, resource addresses,
  identifiers, dependency behavior, and `for_each` keys. Evaluate affected
  expressions and environment isolation; retain the fmt/validate/plan gates.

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
   Apply the independent environment, resource authoring, and locals rules
   above; distinguish explicit values from inherited/generated settings and
   shared state concerns.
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

For module design, environment configuration cleanup, or Terraform/Helm/GitOps
boundaries, read `references/configuration-and-ownership.md`. Reuse implementation
without weakening explicit environment inputs; preserve addresses, ownership, and
the per-environment plan gate. Do not transfer resources between controllers as
an incidental deduplication step.

Use `references/terraform-usage-and-validation.md` for general Terraform usage,
version constraints, sensitive values, and testing. Load
`references/google-cloud-terraform-best-practices.md`,
`references/iam-review-checklist.md`, or `references/firewall-review-checklist.md`
only for relevant Google Cloud, IAM, or network work. Treat Google recommendations
as a comparison baseline, not permission to replace an established repository
workflow or backend. Use
`references/beginner-runbook.md` for basic plan interpretation; its Google Cloud
Storage retirement procedure applies only to that resource and layout. Follow
the target repository's documentation language conventions.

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
