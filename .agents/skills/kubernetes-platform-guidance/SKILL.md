---
name: kubernetes-platform-guidance
description: Kubernetes manifests, workloads, Argo CD GitOps or live read-only cluster diagnosis (K8s、叢集). Not Helm chart templates or app-only edits.
---

# Kubernetes Platform Guidance

Use an evidence-first workflow for Kubernetes questions, diagnosis, and approved
repository changes. Do not infer deployed state from source or render alone.

## Flow

1. Identify the task type (explanation, diagnosis, or repository edit), target
   cluster/environment, namespace, component, repository, and desired-state owner.
   Establish actual client/server versions and relevant API/controller support
   when compatibility matters; never assume current docs match the target.
   For edits, check the actual target branch, staged and unstaged state; stop on
   protected/shared branches and resolve ownership before modifying files.
2. Start with supplied symptoms and relevant source. Trace resource ownership and
   callers: manifests, Helm values/templates, GitOps application/bootstrap, CI,
   and related defaults or schemas, only where applicable. Separate source intent,
   render, Argo CD status, live Kubernetes objects, and runtime evidence.
3. For diagnosis, perform bounded read-only inspections of a named or safely
   discovered context and resources. Compare desired and observed state, events,
   status, and relevant non-secret logs. Follow
   `references/kubernetes-usage-and-validation.md` for safe target discovery,
   field-selected queries, bounded logs, and symptom-to-evidence checks. Inspect
   outputs for sensitivity before retrieval; broad describe/spec dumps are not
   automatically safe. For service/API failures, follow
   `references/service-diagnosis.md`: trace the failing request, inspect the log
   schema, distinguish configured from actual identity, and verify rollout and
   exercised behavior separately. Identify evidence, hypotheses, gaps, and the
   smallest next check; continue safe discriminating checks until a cause is
   evidenced or a specific access/safety gap remains. Do not treat a render as
   runtime readiness or current metrics as history.
4. For requested edits, identify exact owned files, behavior, compatibility and
   rollout impact. Review applicable resource/probe, selector, disruption/storage,
   scaling-owner, security/RBAC and network contracts using the baseline below.
   Ask before expanding scope to other components, IAM, CI, bootstrap, or
   live-system changes. Apply the smallest approved repository diff.
5. Validate against changed behavior: syntax/schema, repository-owned tests,
   relevant Helm render or GitOps discovery check, and final bounded diff/status.
   Separate parse/schema, render, admission, controller and runtime evidence.
   Do not use kubectl diff or server dry-run as read-only validation: they submit
   write-authorized API requests and exercise admission. Report skipped live
   checks and any unverified deployment claims separately.

## References and tools

| When the task involves | Read or run |
|---|---|
| Workload, availability, autoscaling, security or network recommendations | `references/kubernetes-best-practice-baseline.md` |
| Resource diagnosis, safe target discovery, field-selected queries, validation | `references/kubernetes-usage-and-validation.md` |
| A failing service or API request | `references/service-diagnosis.md` |
| Confirmed GKE behavior: Autopilot, identity, dataplane, upgrades | `references/gke-platform-guidance.md` |
| Argo CD bootstrap, Application generation, shared GitOps configuration, deletion policy | `references/gitops-configuration-and-lifecycle.md` |
| KEDA installation or prerequisites in its supported layout | `references/keda-implementation.md` |
| Request, limit or HPA right-sizing | `scripts/workload_usage_report.ts` for historical Cloud Monitoring usage, not `kubectl top` snapshots or ad hoc API scripts |

Official recommendations are a comparison baseline, not permission to change an
established platform or to assume an observed policy is enforced. Check that a
layout-specific reference applies before using it.

For GitOps work, establish Terraform/Helm/Argo CD ownership and distinguish child
autosync, parent prune, finalizers and retention before changing configuration.
Compare generated Application additions and removals and policy for every
affected environment. In the environment-overlay GitOps example layout, shared
deployment defaults belong in the owning `values.yaml`, overlays keep only
environment differences, and application config stays in `app-config/`. Follow
the linked Helm layering contract, preserve discovery markers and validate every
declared environment, not just dev/qa/prod.

For chart template or schema behavior use the helm-chart-best-practices skill.
Service values and Kubernetes manifests stay in scope when the task names their
owning repository; chart ownership does not follow from the presence of Helm
values alone.

## Safety And Stop Conditions

The agent must never execute mutations against live Kubernetes, Argo CD, Git
remotes, cloud, or secrets, even if asked. The agent may provide runnable
Kubernetes mutation commands for the user to execute, following the workspace
contract and the command guidance in
`references/kubernetes-usage-and-validation.md`.

Always pass an explicit `--context`. If the workspace restricts which contexts
may be used (for example only GKE Connect Gateway contexts starting with
`connectgateway_`, via `PI_KUBE_CONTEXT_PREFIX`), follow that policy.

Do not invent contexts, namespaces, identities, endpoints, revisions, or
versions. Stop for unresolved target/owner, conflicting evidence, or unapproved
prerequisite or blast-radius changes. Do not use exec/debug/run/port-forward,
node proxy, Secret get/list/watch, raw kubeconfig, context switching, or
cluster-facing test workloads as diagnostic shortcuts. Official tutorials do not
override the agent execution boundary; use permitted evidence and report the
remaining gap.

## Domain Reporting

Name the affected resources, repository paths, environment, evidence layer,
validation results, client/server/API assumptions, GitOps/Helm relationship when
applicable, runtime gaps, and material resource, rollout, storage, identity,
network or compatibility risk. Distinguish official guidance, repository intent,
admission/defaulting effects and observed behavior.
