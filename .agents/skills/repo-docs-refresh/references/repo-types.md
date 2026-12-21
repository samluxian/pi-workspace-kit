# Adapting by repository type

Identify the type from source, not the name. A repository may combine types; use
the dominant one and borrow sections from the others.

## GitOps desired state (Helm values, Argo CD, Flux)

Entry points: bootstrap/app-of-apps charts, environment declarations, CI entry,
render/diff/validation scripts.

Emphasize:

- delivery chain from application CI to cluster, and who owns each step;
- discovery rules (what makes a unit deployable to an environment);
- configuration layering order and overlay inheritance risks;
- onboarding procedures (new service, new project, new environment);
- automated prune/sync consequences of deleting or disabling files;
- MR diff/validation behavior and its limits.

## Application service or monorepo

Entry points: build files, module layout, application config, Dockerfile/Jib,
CI entry, deployment trigger.

Emphasize:

- module/service map and dependencies between modules;
- local development: prerequisites, run, test, required local services;
- configuration and environment variables (names and sources, never values);
- build, image, security gates, and how deployment is triggered;
- where runtime configuration lives (often another repository).

## Terraform / infrastructure

Entry points: root modules, backends, provider and module versions, CI plan jobs.

Emphasize:

- root module map with ownership and state location (names only);
- plan-first workflow and who applies;
- module inputs/outputs and cross-root dependencies;
- naming and tagging conventions.

Never document state contents or credential handling details beyond names.

## Helm chart or library

Entry points: `Chart.yaml`, values schema/defaults, templates, public API.

Emphasize:

- public interface (values keys, functions) and defaults;
- versioning and compatibility policy;
- examples of common configurations;
- release and validation procedure.

## Platform configuration (agent config, dotfiles, tooling)

Emphasize installation, what is linked or generated, update procedure, and the
contract each component provides.
