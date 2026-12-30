---
name: helm-chart-best-practices
description: Change or validate Helm charts and consumer values, templates, dependencies and renders (Helm chart、values). Not live cluster diagnosis.
---

# Helm Chart Best Practices

Treat chart values, templates, and rendered manifests as a consumer-facing
contract. A chart can be shared or service-specific; do not assume the layout,
resource kinds, or versioning policy before inspecting the target.

## Flow

1. Establish the target chart or consumer repository, the owning layer and the
   requested behavior. Inspect what the change touches: usually the affected
   values, schema, templates/helpers and the consumer overrides that set them.
   Look at Chart.yaml, dependency locks, tests, CI and Helm/Kubernetes version
   support only when the change can affect them.
2. Trace effective values and override order into rendered resources. Chart
   defaults, wrapper/service values, GitOps-injected values and live Kubernetes
   evidence are separate layers. When public values, defaults, selectors, names,
   dependencies or workload behavior change, identify their consumers. Offline
   rendering does not prove lookup/tpl, capability or install/upgrade branches,
   CRD ownership, hooks or test resources.
3. Apply the smallest repository diff that preserves existing consumer behavior
   unless an approved change documents the migration; stop for unresolved
   ownership or breaking-change expectations.
4. Validate with `references/helm-usage-and-validation.md`: lint/schema and a
   local `helm template` of the defaults and affected profiles, asserting the
   changed fields. Add negative cases (false/zero/null) for new required or
   rejected values. Check representative consumers when their contract changes.
   Do not run dependency build/update until local writes are permitted; a
   missing lock can make build behave like update. Never use helm test,
   install/upgrade dry-run, schema bypass or cluster-facing render flags as
   local checks.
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
Report the render diff and validations run. Add consumer-visible API/default
changes, compatibility or migration impact, and checks that could not run only
when they apply.
