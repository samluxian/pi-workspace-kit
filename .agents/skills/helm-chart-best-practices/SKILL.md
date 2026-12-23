---
name: helm-chart-best-practices
description: Change or validate Helm charts and consumer values, templates, dependencies and renders (Helm chart、values). Not live cluster diagnosis.
---

# Helm Chart Best Practices

Treat chart values, templates, and rendered manifests as a consumer-facing
contract. A chart can be shared or service-specific; do not assume the layout,
resource kinds, or versioning policy before inspecting the target.

## Flow

1. Confirm task type, chart/consumer repository, branch/status, chart path and
   version, supported Helm CLI and Kubernetes versions, target environment and
   release, owning layer, and requested behavior. Inspect existing Chart.yaml,
   dependency declarations/lock/artifacts, values, schema (if present),
   templates/helpers, tests, wrappers, CI and relevant consumer overrides.
2. Trace effective values and override order into rendered resources. Separate
   chart defaults, wrapper/service values, GitOps-injected values, and live
   Kubernetes evidence. Identify the API surface and consumers for changes to
   public values, defaults, selectors, names, dependencies, and workload behavior.
   Identify capability/install/upgrade branches, lookup/tpl behavior, CRD ownership,
   hooks and test resources when present; offline rendering does not prove their
   live behavior. Use the general baseline below, not application-only assumptions.
3. For a requested edit, identify exact files, expected render diff, compatibility,
   migration and release impact. Preserve existing consumer behavior unless an
   approved change documents the migration; stop for unresolved ownership or
   breaking-change expectations.
4. Apply the smallest approved repository diff. Follow
   `references/helm-usage-and-validation.md` for dependency preparation,
   lint/schema, and local `helm template` checks of defaults and relevant profiles.
   Do not run dependency build/update or enable dependency downloads until their
   local writes are permitted; a missing lock can make build behave like update.
   Assert affected fields and negative cases for new required/rejected values,
   including false/zero/null when relevant. Check representative consumers when
   the change affects their contract. Never use helm test, install/upgrade dry-run,
   schema bypass, or cluster-facing render flags as a shortcut for local checks;
   record any unavailable consumer or runtime validation as a gap.
5. For releases, derive claims from the exact source/tag diff and validation
   evidence. Separate capability, changed behavior, breaking change, migration,
   and limitations. A render proves intent, not deployed health.

## References and tools

| When the task involves | Read or run |
|---|---|
| Any chart: official recommendations to compare against | `references/helm-chart-best-practice-baseline.md` |
| CLI semantics, dependency preparation, lint, schema, local render, sensitive output | `references/helm-usage-and-validation.md` |
| Before/after renders across consumers, targets or environments | `scripts/render_compare.ts` instead of ad hoc render loops; it can package a private dependency chart from its source ref when the registry is unreachable |
| Shared defaults, environment overlays, bootstrap values or configuration cleanup | `references/configuration-layering.md` |
| An application chart whose values API matches the documented pattern | `references/api-and-values-contract.md`, `references/compatibility-and-review.md` |
| Application-chart test matrices and helper examples | `references/validation.md` |
| KEDA autoscaling behavior | `references/keda-autoscaling-contract.md` |
| A shared chart release | `references/release-notes.md` |

Application-chart references apply only when the target matches their pattern;
for other charts derive equivalent checks from the chart's own contract. Treat
recommendations as a comparison: do not impose a CLI upgrade, chart format,
values layout, dependency source or release workflow without scope.

For layering work, trace direct YAML readers as well as Helm, and preserve each
affected environment's effective values and render, including list/null/false
semantics. A generic YAML merge is not Helm validation. In the
environment-overlay GitOps example layout, cross-environment deployment defaults
go in the owning `values.yaml`, overlays keep only environment differences, and
application configuration stays in `app-config/`. Follow the reference's layout
contract, discovery-marker safeguards and complete environment matrix; do not
assume only three environments exist.

## Safety And Reporting

Only edit owned repository files on an allowed branch. Do not run mutating
`helm`, `kubectl`, Argo CD, Git remote, or cloud operations, or read secrets.
Inspect render inputs and helpers before execution: compact summaries and dry-run
flags do not guarantee secret-safe output or side-effect-free execution.
Report changed chart API/defaults, CLI/capability assumptions, dependency lock and
preparation status, render evidence, consumer compatibility, migration/release
impact, and skipped checks; mention KEDA or GitOps only when relevant.
