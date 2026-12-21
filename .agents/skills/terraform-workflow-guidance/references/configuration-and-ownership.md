# Terraform Configuration and Ownership

Read this for module design, environment configuration cleanup, or Terraform /
Helm / GitOps boundaries. Follow the skill's independent-environment contract and
`terraform-usage-and-validation.md`. This reference does not authorize resource
adoption, state movement, new roots, backend changes, or live mutation.

## Official design guidance

- HashiCorp recommends relatively flat module composition: the root connects
  focused child modules and passes dependencies through explicit inputs. Do not
  embed a module's own copy of infrastructure that the caller should supply.
- Use modules for meaningful infrastructure capabilities and lifecycle boundaries,
  not a wrapper around every resource or deeply nested forwarding layers. Use
  typed, described inputs and clear outputs; keep simple values inline and give
  complex expressions meaningful local names without overusing either abstraction.
- Group roots and state by operational responsibility, access, and lifecycle where
  justified. HashiCorp distinguishes HCP Terraform workspaces from CLI workspaces.
  CLI workspaces are not appropriate isolation for deployments requiring separate
  credentials/access controls and are not a substitute for system decomposition.
- Follow existing version and lock policies. Provider constraints plus the root
  lock file control provider selection; remote module versions need their own
  reviewed constraints or immutable references. A formatting refactor must not
  silently become a dependency upgrade.

## Adopted environment and reuse contract

- Reuse implementation, not another environment's desired state. Shared modules
  accept explicit environment inputs; do not create qa/prod by rewriting dev,
  merging dev as a baseline, or falling back to another environment on missing keys.
- Identical current values do not prove shared policy or lifecycle. Keep resource
  membership, names, endpoints, sizing, timeouts, and security settings explicit
  for each environment under this skill's contract. Do not import the Helm
  common-values pattern into Terraform environment configuration by analogy.
- Genuinely environment-independent implementation and pure derivations may be
  shared. Keep the effect and callers of changes visible; do not hide environment
  resource settings behind mutable shared defaults or cascades of locals.
- Use stable, meaningful `for_each` keys where already required by resource
  identity. Preserve keys and addresses during cleanup; changing collection shape,
  module paths, or `count`/`for_each` can be a state-address migration even when
  cloud argument values look identical.
- Prefer the repository's established roots, inputs, and execution wrapper. Do
  not demand a particular directory layout, one repository per module, environment
  branches, new workspaces, or an additional orchestration tool merely for style.

## Maintainable resource template

This is the workspace default for repeated resources. The examples show the
input and instance-shaping patterns, not a complete root or a prescription to
create these live resources. Retain existing provider, backend, and CI layout.

| File | Responsibility |
| --- | --- |
| Environment `terraform.tfvars` | Explicit, non-secret values keyed by the object operators manage. |
| `variables.tf` | Typed, described inputs; validate constraints that help catch mistakes before plan. |
| Domain `.tf` file | Resource logic and any necessary local transformations. |
| `imports.tf` | Reviewed, one-time adoption, separate from normal desired configuration. |

**Firewall pattern.** Put each rule's network, name, source ranges, direction,
priority, and protocol/port settings in that environment's input file. The map
key (for example, `gateway_health`) is the Terraform identity, not the display
name. For this allow-rule example, declare `firewall_rules` as a typed map of
objects with an `allow` collection of `{ protocol, ports }` objects. Model other
provider-supported settings explicitly when needed; do not reuse an allow-only
schema for deny rules or other types with different semantics.

```hcl
resource "google_compute_firewall" "rules" {
  for_each = var.firewall_rules

  project       = var.project_id
  name          = each.value.name
  network       = each.value.network
  direction     = each.value.direction
  priority      = each.value.priority
  source_ranges = each.value.source_ranges

  dynamic "allow" {
    for_each = each.value.allow
    content {
      protocol = allow.value.protocol
      ports    = allow.value.ports
    }
  }
}
```

**Human IAM pattern.** Put accounts and their roles together so a reviewer can
see a person's access in one place. For direct users, use `map(set(string))` and
expand it to stable `(role, member)` instance keys in a local. Use an explicit
principal type when the input also admits groups or other identities. Keep
existing state keys when refactoring.

```hcl
# terraform.tfvars
project_user_access = {
  "alice@example.com" = [
    "roles/container.viewer",
    "roles/logging.viewer",
  ]
}
```

```hcl
locals {
  project_user_grants = merge({}, [
    for email, roles in var.project_user_access : {
      for role in roles : "${role}/user:${email}" => {
        role   = role
        member = "user:${email}"
      }
    }
  ]...)
}

resource "google_project_iam_member" "user_access" {
  for_each = local.project_user_grants

  project = var.project_id
  role    = each.value.role
  member  = each.value.member
}
```

**Separate initial adoption.** Use a fixed list of reviewed existing keys (or
an explicit map of keys to verified import IDs). The example derives the ID
from values verified against the live object. Check provider import syntax and
Terraform version first. Never seed the allowlist from the full input map or
extend it for a resource that does not already exist.

```hcl
# imports.tf
import {
  for_each = {
    for key, rule in var.firewall_rules : key => rule
    if contains(["gateway_health"], key)
  }
  to = google_compute_firewall.rules[each.key]
  id = "projects/${var.project_id}/global/firewalls/${each.value.name}"
}
```

For buckets, services, and other repeated resources, use the same shape: a
stable domain key, explicit per-environment values, a resource or focused module
consuming the typed map, and an adoption list only if needed. Prefer literal
blocks when a resource is genuinely singular or a nested block is fixed. To
validate this pattern, confirm input/address equivalence where applicable and
check that a hypothetical new key is outside the import set. A real adoption
plan should show only the expected imports, with no add/change/destroy unless
separately approved. Remove temporary imports only after all affected roots
have completed adoption and fresh plans show no unexpected changes; follow
`state-handoffs-and-recovery.md` if the repository keeps import history or an
ownership transfer is involved.

## Terraform, Helm, and GitOps boundary

- Identify the current owner of infrastructure, cluster, Argo CD installation,
  bootstrap declarations, downstream Applications, and workloads before editing.
  A possible boundary is Terraform owning infrastructure plus Argo CD/bootstrap,
  with Argo CD owning downstream resources. It is not a mandatory architecture.
- A Terraform-managed Helm release and an Argo CD Helm source have different
  lifecycle owners. Do not manage the same object from both. Root bootstrap
  configuration managed by Terraform remains Terraform-owned after installation.
- Classify each setting at its owning layer: provider/backend inputs, Terraform
  module arguments, chart values, generated Application policy, or workload
  configuration. Fix that layer instead of duplicating settings across owners.
- Pass only necessary non-secret outputs across boundaries using established,
  appropriately scoped mechanisms. Do not add full-state access, kubeconfig
  exports, credential outputs, or secret payloads to simplify composition.
- Moving an object between these owners requires an explicit handoff plan and
  `state-handoffs-and-recovery.md`; deleting a declaration is not proof of a safe
  transfer. For Application/finalizer effects, also consult the Kubernetes skill's
  [GitOps lifecycle reference](../../kubernetes-platform-guidance/references/gitops-configuration-and-lifecycle.md).

## Configuration-only acceptance

1. Enumerate every affected root/environment, input source, backend identity, and
   resource membership without reading state, saved plans, or secret values.
2. Compare before/after effective non-secret inputs and derived keys/addresses.
   Check that changing one environment's explicit input leaves others unchanged.
   Do not call a generic merge or HCL parse equivalent to Terraform evaluation.
3. Run existing safe tests and the repository's fmt/validate gate. Retain the
   unsaved-plan gate for each affected environment when permitted; configuration
   cleanup should not introduce cloud actions, unexpected drift, or replacement.
4. Report input equivalence, environment isolation, and fmt/validate/plan as
   separate results. An unavailable plan is a validation gap, not a zero-change
   plan. Do not use apply, targeted plans, state changes, or a different environment
   to manufacture confidence.

## Sources and interpretation

- [Terraform style guide](https://developer.hashicorp.com/terraform/language/style)
- [Module composition and dependency inversion](https://developer.hashicorp.com/terraform/language/modules/develop/composition)
- [CLI workspace purpose and limitations](https://developer.hashicorp.com/terraform/cli/workspaces)
- [Dependency lock file](https://developer.hashicorp.com/terraform/language/files/dependency-lock)
- [Argo CD Helm lifecycle](https://argo-cd.readthedocs.io/en/stable/user-guide/helm/)

The independent-environment rule and cross-controller ownership checks are this
workspace's adopted contract. Do not present them as a HashiCorp prohibition on
all shared defaults, or treat official examples as authorization to restructure
a target repository or migrate its state.
