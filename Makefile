.DEFAULT_GOAL := help

WORKSPACE_ROOT ?= $(abspath ..)
INIT_WORKSPACE_SCRIPT := ./scripts/init-workspace.sh

.PHONY: typecheck test check
typecheck test check:
	@npm run $@

.PHONY: help workspace-init workspace-check workspace-contract-only extensions-update

.PHONY: start briefing memory-init today resume-work wrap-up catalog history
start: briefing
	@cd "$(WORKSPACE_ROOT)" && export PI_WORK_BRIEFED=1 && exec pi

briefing memory-init today resume-work wrap-up catalog history:
	@node scripts/work.ts --workspace-root "$(WORKSPACE_ROOT)" $(patsubst memory-init,init,$@)

help:
	@printf '%s\n' \
		'make typecheck | test | check  Check TypeScript, run tests, or both (npm ci first)' \
		'make start                    Show briefing then launch Pi in the workspace' \
		'make briefing                 Local work + Git counts for PI_WORK_REPOS=api,charts' \
		'make catalog | history        Show saved service links or lessons' \
		'make memory-init              Initialize only local memory (no sync)' \
		'make today | resume-work | wrap-up  Show local work summaries' \
		'make workspace-check          Check workspace and Pi-local readiness' \
		'make workspace-init           Install and check Pi, skills, extensions, memory and kuberc' \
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
