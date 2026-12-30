.DEFAULT_GOAL := help

WORKSPACE_ROOT ?= $(abspath ..)
INIT_WORKSPACE_SCRIPT := ./scripts/init-workspace.sh

.PHONY: typecheck test check
typecheck test check:
	@npm run $@

.PHONY: help workspace-init workspace-check workspace-contract-only extensions-update

help:
	@printf '%s\n' \
		'make typecheck | test | check  Check TypeScript, run tests, or both (npm ci first)' \
		'make workspace-check          Check workspace and Pi-local readiness' \
		'make workspace-init           Install and check Pi, skills, extensions and kuberc' \
		'make workspace-contract-only  Install only AGENTS.md and project-scoped skills' \
		'make extensions-update        Reinstall managed extensions and update all Pi packages' \
		'' \
		'Override the default workspace root with WORKSPACE_ROOT=/path/to/workspace'

workspace-init:
	"$(INIT_WORKSPACE_SCRIPT)" --workspace-root "$(WORKSPACE_ROOT)"
	"$(INIT_WORKSPACE_SCRIPT)" --workspace-root "$(WORKSPACE_ROOT)" --check

workspace-check:
	"$(INIT_WORKSPACE_SCRIPT)" --workspace-root "$(WORKSPACE_ROOT)" --check

workspace-contract-only:
	"$(INIT_WORKSPACE_SCRIPT)" --workspace-root "$(WORKSPACE_ROOT)" --no-pi-local

extensions-update: workspace-init
	cd "$(WORKSPACE_ROOT)" && pi update --extensions
	"$(INIT_WORKSPACE_SCRIPT)" --workspace-root "$(WORKSPACE_ROOT)" --check
