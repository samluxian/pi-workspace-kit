# GitOps Configuration and Lifecycle

Read this for Argo CD bootstrap, Helm-generated Applications, ApplicationSets,
shared GitOps configuration, or deletion-policy review. Repository changes need
explicit scope; Argo CD, Kubernetes, cloud, and Git remotes remain inspection-only.
Official `stable` documentation is a baseline, not proof of target-version support
or live configuration.

## Establish one intended owner

- Trace infrastructure provisioning -> Argo CD installation -> root Application
  or ApplicationSet -> child Applications -> workloads and platform resources.
  Record who owns each object and any independently controlled fields.
- A common division is Terraform owning infrastructure and the Argo CD installation
  or root declaration, with Argo CD owning downstream desired state. This is an
  architectural option, not a requirement to move existing resources. Terraform
  ownership is ongoing reconciliation, not merely a one-time initialization.
- Do not let Terraform, a separate Helm release, and Argo CD compete to manage
  the same object. An ownership transfer is a separately reviewed migration with
  address/state and deletion implications, not a source-file cleanup.
- With a Helm source, Argo CD uses Helm to render manifests; Argo CD owns their
  lifecycle rather than creating an ordinary Helm-managed release. Trace hooks,
  CRDs, resource tracking, and autoscaler-owned fields separately.
- Keep deployment configuration reviewable in Git. Avoid duplicating one setting
  across values files, inline values, parameters, and imperative overrides unless
  each precedence layer has a demonstrated purpose. Apply the Helm skill's
  [configuration-layering workflow](../../helm-chart-best-practices/references/configuration-layering.md)
  for shared defaults and scripts that bypass Helm merging.

## Keep deployment defaults and application configuration separate

For a repository that explicitly adopts the environment-overlay layout, apply the
[example layout contract](../../helm-chart-best-practices/references/configuration-layering.md#example-environment-overlay-gitops-layout).
Shared deployment settings belong in the owning `values.yaml`; environment
files retain actual differences. Application configuration belongs in
`app-config/`, not alongside workload sizing, images or GitOps policies.
Application-config common defaults remain in their existing config layer.
Kubernetes references and mount wiring are not application payloads; keep secrets
out of both layers.

Before moving configuration, trace generator patterns, value-file order and direct
readers. Preserve environment files used as service-discovery markers, even if
all their settings can be inherited: removing a marker may remove an Application
and cascade through pruning/finalizers. Existing legacy config-file support is
not a mandate to add more mixed files. Derive coverage from all actual declarations
and prove unchanged effective config and generated Applications for a cleanup,
including intentional exceptions and environments beyond the usual three.
Do not modify deployment repositories merely to update this guidance.

## Choose the application generator deliberately

- Official Argo CD bootstrap guidance recommends evaluating ApplicationSets,
  particularly cluster generators, and also supports App of Apps. Keep a working
  App of Apps implementation unless scale, fleet selection, or repeated generation
  logic justifies migration. Do not introduce ApplicationSet only to add finalizers.
- App of Apps is an admin-level capability. Restrict parent-source write access
  and review changes to project, destination, source, and generated Applications.
  Use dedicated AppProjects with bounded repositories, destinations, and kinds.
  Access to the Argo CD namespace is especially privileged; a Namespace kind
  whitelist is not a namespace-name restriction.
- For ApplicationSets, distinguish generated Application changes from workloads
  managed by each Application. `applicationsSync: create-update` can prevent
  controller-driven Application deletion; it does not by itself protect against
  deletion through owner references when the ApplicationSet is removed.
  `preserveResourcesOnDeletion: true` preserves managed resources and can conflict
  with an intended remove-from-Git-and-clean-up workflow. Verify controller policy
  overrides and target support before recommending either setting.

## Separate synchronization from deletion

| Control | Meaning |
| --- | --- |
| Child automated sync | Whether workload differences are automatically applied |
| Parent prune | Whether child Application objects absent from parent desired state are removed |
| Application deletion finalizer | Whether deleting that Application cascades to its managed resources |
| Resource prune/delete options | Exceptions or confirmation gates for individual managed resources |

- Finalizers are not inherited. Put `resources-finalizer.argocd.argoproj.io` on
  each Application intended to cascade. A root finalizer can extend deletion to
  an entire application tree; treat root deletion as an environment-level event.
- Turning off child autosync does not prevent the parent from pruning that child
  or its finalizer from cleaning up resources. `allowEmpty: false` protects an
  entirely empty desired state, not arbitrary bulk removals or an empty service
  set while AppProjects or other objects remain.
- Distinguish `Prune=confirm` from `Delete=confirm`: removal during sync and cleanup
  during Application deletion are separate paths. For intentional retained data,
  `Delete=false` does not also prevent pruning; decide both paths explicitly.
- Review shared Namespace, PVC, CRD, and operator ownership before choosing
  retention or confirmation exceptions. A retained PVC is not a backup. Do not
  silently replace an agreed cascade policy with orphaning or global confirmation.
- Existing Applications must receive the intended finalizer before their discovery
  marker is removed. Adding a template finalizer cannot retroactively clean up
  resources already orphaned by an earlier Application deletion.

## Review and validation gates

- Derive coverage from actual environment declarations, not a second hardcoded
  list. Use existing CI/render tests to show Application additions, removals, and
  identity or policy changes. Require explicit review of intended removals; a
  successful YAML parse or aggregate count is not sufficient deletion evidence.
- For configuration-only refactors, compare every affected environment's effective
  inputs and rendered Applications. Preserve identities, project/destination,
  source/revision, sync policy, finalizers, and resource ownership. Check missing
  declaration/marker behavior without exposing secret-bearing manifests.
- Keep useful guards such as shared-resource detection and deliberate autoscaler
  ownership. Do not blanket-enable autosync, server-side apply, pruning, or ignore
  rules as a style cleanup. Establish actual controller and chart support first.
- Separate local render proof, Argo CD reconciliation, live ownership, and runtime
  behavior. Missing tools, unavailable live evidence, and unverified migrations
  must remain explicit gaps. Never validate deletion by initiating a live delete.

## Sources and adopted practice

- [Cluster bootstrapping and App of Apps privilege](https://argo-cd.readthedocs.io/en/stable/operator-manual/cluster-bootstrapping/)
- [Helm rendering lifecycle and precedence](https://argo-cd.readthedocs.io/en/stable/user-guide/helm/)
- [Projects and permission boundaries](https://argo-cd.readthedocs.io/en/stable/user-guide/projects/)
- [Application deletion and finalizers](https://argo-cd.readthedocs.io/en/stable/user-guide/app_deletion/)
- [Automated sync and allow-empty](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/)
- [Prune/delete options and shared-resource detection](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/)
- [ApplicationSet modification policies](https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Controlling-Resource-Modification/)
- [ApplicationSet deletion](https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Application-Deletion/)
- [GitOps configuration and immutable inputs](https://argo-cd.readthedocs.io/en/stable/user-guide/best_practices/)

The ownership split and review gates are adopted workspace design guidance built
on these semantics. They are not proof that a target has this architecture or
that every environment should use the same automation or retention policy.
