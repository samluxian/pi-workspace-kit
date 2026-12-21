# Platform and release checks

Platform-neutral core first. Select only checks relevant to the target service.
Unknown target versions, controllers or hosting behavior are verification gaps.
Parent performs any necessary environment reads under existing domain rules.
Review does not authorize active probes, mutation, test workloads or deployment.

## All hosting platforms

- Match listener address, port and protocol to the ingress/proxy/backend contract.
  Check TLS termination and forwarded-header trust without exposing certificates
  or credentials. Configuration consistency does not prove live reachability.
- Examine startup/readiness behavior, dependency timeouts and safe shutdown/drain.
  Account for in-flight requests/jobs and acknowledgement/commit order.
- Verify concurrency/worker/pool limits against platform limits and total replicas.
  Autoscaling the app can overload the database or multiply external API spend.
- Review rolling-version API/event/schema compatibility. Prefer compatible staged
  migrations where required; identify irreversible data changes and rollback limits.
  A rollback command alone does not undo a schema or business data transformation.
- Check durable state ownership, restart behavior, recovery assumptions, and backup/
  restore evidence when data durability is material. Never assume backups were tested.
- Check actionable errors/metrics and bounded logging for critical flows without
  requiring a new observability stack. Source instrumentation is not delivery proof.
- For serverless or managed platforms, inspect supplied non-secret timeout,
  concurrency, connection-reuse, cold-start and scale limits. Do not impose Kubernetes
  manifests or platform-specific settings on an unrelated host.

## Kubernetes, only when applicable

Use workspace Kubernetes guidance, and Helm guidance when chart behavior matters.
Separate source, render, admission/controller behavior and observed runtime.

- Listener -> container/service targetPort -> Service selector -> workload labels
  -> ingress/gateway backend: trace the applicable non-secret wiring. A declared
  containerPort does not create an actual listener.
- Readiness determines traffic eligibility; liveness should target failures a restart
  can remedy, not temporary downstream slowness. Startup probes protect slow startup.
  Inspect failure thresholds/timing against known behavior, not arbitrary numbers.
- Check graceful termination, traffic drain and shutdown budgets; account for
  readiness propagation and active jobs. Inspect availability/rollout constraints
  for the service's actual replica count and requirements.
- Compare CPU/memory requests and limits with permitted measurements when available.
  Requests affect scheduling, CPU limits can throttle, memory exhaustion can kill.
  No evidence means a capacity gap, not permission to invent resource values.
- Inspect autoscaling signals and bounds, scale-to-zero/startup assumptions and
  downstream capacity. Do not recommend HPA/KEDA by default or create competing owners.
- Inspect service accounts, non-root/capabilities/filesystem settings and least-
  privilege access where applicable. Secret references do not authorize payload reads.
- Inspect required DNS/ingress/egress paths, NetworkPolicy semantics and the network
  plugin's enforcement support. A policy file alone proves neither enforcement nor
  working DNS. Do not require default-deny without accounting for necessary paths.
- Check storage access/persistence and version compatibility only where relevant.
  Never infer deployed readiness from a passing lint, schema check or local render.

## Evidence-efficient stop rules

For each material claim, use the narrowest owning-layer evidence. Stop when the
question is answered. If source cannot establish live behavior, record the gap
and one bounded next check, rather than deploying probes or broadening scope.
No broad describe/spec/log dumps; select non-secret fields and bounded safe logs.
No exec, debug, run, port-forward, Secret get/list, server dry-run or kubectl diff.
Do not run existing application/test helpers unless separately authorized and
reviewed for side effects; this skill is inspection-only.

## Primary baselines

- Probes: https://kubernetes.io/docs/concepts/workloads/pods/probes/
- Resources: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
- Network policies: https://kubernetes.io/docs/concepts/services-networking/network-policies/
- Production considerations: https://kubernetes.io/docs/setup/production-environment/

Use target-version behavior and actual artifacts when they differ from current
vendor guidance. None of these references grants permission for platform changes.
