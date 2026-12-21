# Helm Configuration Layering

Read this for shared defaults, environment overlays, bootstrap values, or a
configuration-only cleanup. Follow `helm-usage-and-validation.md` for permitted
commands. These recommendations do not authorize edits to consumers or CI outside
the user's scope, dependency preparation, or live operations.

## Official semantics

- Chart defaults are overridden by parent-chart values, then supplied values
  files, then command-line overrides. Parent overrides use the dependency name or
  alias; arbitrary parent values are not visible to a subchart. Use `global`
  only for an intentionally shared interface, not to flatten every setting.
- Helm coalesces maps, while scalars and arrays are replaced. A later values file
  does not append a runner-tag, destination, or sync-option list to its default.
  Setting a default key to `null` can remove that key during coalescing.
- YAML anchors are document-local, not a cross-file inheritance mechanism. They
  expand during parsing and may disappear on re-encoding. A map copied by an
  anchor is not a live reference to an independently merged parent map.
- For Argo CD Helm sources, precedence from highest to lowest is `parameters`,
  `valuesObject`, `values`, `valueFiles`, chart defaults. Later `valueFiles` win.
  Read all effective sources, not just the committed environment file.
- Verify the target's Helm and Argo CD versions. Current documentation, optional
  glob support, parser flags, and generic YAML merge tools do not establish the
  target renderer's behavior.

## Adopted maintenance workflow

1. Inventory the affected declarations and their consumers. Locate chart and
   wrapper defaults, project/service overrides, values-file ordering, schemas,
   CI-generated parameters, discovery markers, and scripts that read YAML directly.
   A script reading one declaration does not automatically inherit Helm defaults.
2. Classify settings by meaning and owner, not textual equality. Put genuinely
   shared policy/defaults in the existing common values layer when changing that
   default is intended to affect its consumers. Keep environment identity,
   resource membership, endpoints, sizing, and intentional exceptions explicit
   where required by the repository contract. Never use one environment as
   another's base merely because their current values match.
3. Keep the hierarchy shallow: chart defaults, an existing shared/project layer
   when needed, and environment/service exceptions. Do not add every possible
   layer, turn all keys into globals, or create another registry of environments.
   Respect the actual deployment layout rather than imposing this file structure.
4. When moving a key, update its existing direct readers within authorized scope
   or retain the required declaration field. Preserve precedence and error
   propagation; a malformed declaration must not silently become a shared default.
   If another repository or surface needs a change, ask before expanding scope.
5. Preserve scalar types, explicit `false` and `0`, empty collections, null/remove
   behavior, and full-list overrides. Retain mandatory identity checks even when
   a value can be inherited. Do not relax missing-file or schema validation just
   to make a cleanup pass.

## Example: environment-overlay GitOps layout

Apply this contract only when the target repository explicitly follows an
equivalent layout: one directory per service, a shared `values.yaml`, overlay
files such as `values.<cluster>.<env>.yaml`, an `app-config/` directory for
application configuration, and an app-of-apps (or ApplicationSet) generator that
discovers services from those files. Confirm each element from source first.

- Put deployment settings intended as defaults across all declared environments
  in the owning service/platform/bootstrap `values.yaml`. Keep overlay files
  focused on actual environment differences. Apply this rule to new and changed
  settings, not as permission for unrelated cleanup.
- Equal values in only some environments are not automatically universal defaults.
  If a shared default is appropriate, retain explicit exceptions for other
  environments and verify them all; otherwise retain the environment overrides.
  Do not copy one environment as the base for the others or create a new shared
  layer merely to avoid using the existing `values.yaml`.
- Keep application configuration payloads and application-level options in the
  service's `app-config/`, using the existing naming and discovery patterns.
  Do not mix them into root deployment values with images, resources, probes,
  scheduling, ingress, scaling, or GitOps policy. Shared application configuration
  still belongs to the existing application-config layer, not deployment defaults.
  Preserve existing cross-service config ownership rather than duplicating it.
- Distinguish application config from Kubernetes wiring: ConfigMap/Secret names,
  references, mounts and chart enablement remain in their defining deployment
  contract. Never move secret payloads into either values files or `app-config/`.
- Inspect the actual Application generator before moving files. Record which
  value files it loads and in what order (for example shared values, legacy
  config files, discovered `app-config` files, optional cluster values, then
  environment values), and how helpers order common versus service-specific
  config. Treat this as a repository observation, not a Helm default.
- Existing legacy mixed-config support is compatibility behavior, not a reason to
  add new mixed config files. Moving legacy files requires explicit edit scope,
  corresponding discovery/reader checks and unchanged effective configuration.
- Preserve environment declaration files even when they become empty if the
  generator discovers services through them. Removing a marker can remove an
  Application and trigger pruning/finalizers.
- Derive the validation matrix from actual declarations, including any fourth or
  later environment. For a configuration-only move, require unchanged effective
  deployment and application configuration in every affected environment. If
  inputs may contain secrets, use safe selected evidence and report any render
  gap rather than reading or rendering payloads and redacting afterward.

This is an example maintenance policy for that layout, not an official Helm
directory requirement or proof of deployed state.

## Equivalence and acceptance

- Establish the before/after inputs for every affected declaration. Compare
  effective non-secret values and rendered resource identities, namespaces,
  destinations, value-file order, injected parameters, sync policies, and deletion
  finalizers. Check intentional exceptions as well as common defaults.
- Normalize mapping-key order and presentation for comparisons; preserve array
  order, types, and missing-versus-null distinctions. Match the repository's YAML
  anchor mode. A generic YAML deep merge is supporting evidence, not proof of
  Helm coalescing, subchart scope, schema validation, or rendered equivalence.
- Use existing tests to cover inherited defaults, environment overrides, valid
  false/zero, list replacement, null semantics, and missing/malformed inputs as
  applicable. Verify direct CI readers separately from Helm rendering. Do not
  create new offline test scripts without explicit authorization.
- Run the repository's affected lint/schema/render checks with supported tools.
  Project only confirmed non-secret fields; do not render secret-bearing inputs
  and redact afterward. Missing Helm/dependencies is a render gap, not a pass.
- For a configuration-only cleanup, require unchanged effective behavior in every
  affected environment. A change to synchronization, resource selection, names,
  or retention is a behavior change requiring separate agreement, not deduplication.

## Sources

- [Helm values files and null removal](https://helm.sh/docs/v3/chart_template_guide/values_files/)
- [Helm coalescing: map merge and array replacement](https://pkg.go.dev/helm.sh/helm/v3/pkg/chartutil#CoalesceValues)
- [Subcharts and globals](https://helm.sh/docs/v3/chart_template_guide/subcharts_and_globals/)
- [YAML techniques and anchors](https://helm.sh/docs/v3/chart_template_guide/yaml_techniques/)
- [Argo CD Helm lifecycle and value precedence](https://argo-cd.readthedocs.io/en/stable/user-guide/helm/)

The semantics above come from official sources. The maintenance and acceptance
workflow is this workspace's adopted practice, not a vendor-required directory
layout. Versioned Helm 3 examples do not mandate a Helm major for every target.
