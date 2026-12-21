#!/usr/bin/env bash

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/init-workspace.sh [--workspace-root <path>] [--no-pi-local] [--check]

Rebuild the managed workspace contract, skills, extensions, and dependencies.
Unknown extensions are preserved; unmanaged contract or kuberc paths stop installation.
Full initialization also links kuberc, and enables local memory.
Contract-only mode skips these steps; --check reports readiness read-only.

  <workspace-root>/AGENTS.md       -> <skills-repo>/AGENTS.md
  <workspace-root>/.agents/skills -> <skills-repo>/.agents/skills

The workspace root defaults to the parent directory of the skills repository.

Options:
  --no-pi-local  Install only the workspace contract and skills links.
  --pi-local     Compatibility alias; Pi-local installation is enabled by default.
  --check        Report workspace and extension readiness without changing files.
EOF
}

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
skills_repo="$(dirname -- "$script_dir")"
workspace_root="$(dirname -- "$skills_repo")"
pi_local=true
check_only=false

while (($# > 0)); do
  case "$1" in
    --workspace-root)
      if (($# < 2)); then
        echo "error: --workspace-root requires a path" >&2
        usage >&2
        exit 2
      fi
      workspace_root="$2"
      shift 2
      ;;
    --pi-local)
      pi_local=true
      shift
      ;;
    --no-pi-local)
      pi_local=false
      shift
      ;;
    --check)
      check_only=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "error: unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ ! -d "$workspace_root" ]]; then
  echo "error: workspace root is not a directory: $workspace_root" >&2
  exit 1
fi

workspace_root="$(cd -- "$workspace_root" && pwd -P)"
agents_source="$skills_repo/AGENTS.md"
skills_source="$skills_repo/.agents/skills"
agents_destination="$workspace_root/AGENTS.md"
agents_dir="$workspace_root/.agents"
skills_destination="$agents_dir/skills"
kuberc_source="$skills_repo/config/kuberc"
kuberc_dir="${HOME:?HOME must be set}/.kube"
kuberc_destination="$kuberc_dir/kuberc"

if $pi_local && [[ ! -f "$kuberc_source" ]]; then
  echo "error: canonical kuberc not found: $kuberc_source" >&2
  exit 1
fi

if [[ ! -f "$agents_source" ]]; then
  echo "error: canonical AGENTS.md not found: $agents_source" >&2
  exit 1
fi

if [[ ! -d "$skills_source" ]]; then
  echo "error: project-scoped skills directory not found: $skills_source" >&2
  exit 1
fi

pi_dir="$workspace_root/.pi"
pi_settings="$pi_dir/settings.json"
extensions_source="$skills_repo/extensions"
extensions_destination="$pi_dir/extensions"
managed_manifest="$pi_dir/pi-workspace-kit-managed.json"
dependencies_manifest="$skills_repo/package.json"
web_access_package="npm:pi-web-access"
web_access_destination="$pi_dir/npm/node_modules/pi-web-access"
if [[ ! -f "$dependencies_manifest" || ! -f "$skills_repo/package-lock.json" ]]; then
  echo "error: missing package.json or package-lock.json in $skills_repo" >&2
  exit 1
fi
# The extensions directory is optional; an empty inventory removes managed extensions.
extension_names=()
if [[ -d "$extensions_source" ]]; then
  mapfile -t extension_names < <(find "$extensions_source" -mindepth 1 -maxdepth 1 -type d ! -name shared -printf '%f\n' | sort)
fi
# Plain JavaScript on purpose: this check must run before any .ts helper.
if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number);
process.exit(a < 24 || (a === 24 && b < 12) || (a === 25 && b < 2) || !process.features.typescript ? 1 : 0)'; then
  echo "error: Node.js 24.12+ (25.2+ for Node 25) with native TypeScript support is required" >&2
  exit 1
fi
helper() { node "$script_dir/workspace.ts" "$@"; }
declared_extensions="$(helper inventory "$dependencies_manifest")"
if [[ "$(printf '%s\n' "${extension_names[@]}")" != "$declared_extensions" ]]; then
  echo "error: extensions directory and package pi.extensions inventory differ: $dependencies_manifest" >&2
  exit 1
fi

# Shared helpers are managed like the four entry directories, but must not
# be discovered by Pi as a standalone extension.
if (( ${#extension_names[@]} )); then
  shared="$extensions_source/shared"
  if [[ ! -f "$shared/client.ts" || ! -f "$shared/skills.ts" || ! -f "$shared/repository.ts" || -e "$shared/index.js" || -e "$shared/index.ts" || -e "$shared/package.json" ]]; then
    echo "error: missing or invalid shared extension helpers" >&2
    exit 1
  fi
  extension_names+=(shared)
fi

load_managed_extensions() {
  [[ -f "$managed_manifest" ]] || {
    # No manifest means no prior ownership of local extension directories.
    return 0
  }
  helper managed-list "$managed_manifest"
}

# Validate existing memory before changing any managed paths. Never print notes.
if $pi_local || $check_only; then
  if ! memory_status="$(node "$script_dir/work.ts" --workspace-root "$workspace_root" status)"; then
    echo "local memory: invalid or unsafe (preserved)" >&2
    exit 1
  fi
fi

managed_extensions_output="$(load_managed_extensions)"
mapfile -t managed_extension_names < <(printf '%s' "$managed_extensions_output")

is_managed_extension() {
  local candidate="$1"
  local extension_name
  for extension_name in "${managed_extension_names[@]}"; do
    [[ "$candidate" == "$extension_name" ]] && return 0
  done
  return 1
}

find_unmanaged_extensions() {
  local candidate
  [[ -d "$extensions_destination" ]] || return 0
  while IFS= read -r candidate; do
    is_managed_extension "$candidate" || printf '%s\n' "$candidate"
  done < <(
    find "$extensions_destination" -mindepth 1 -maxdepth 1 \
      \( \( -type d -o -type l \) ! -name node_modules \
      -o -type f \( -name '*.ts' -o -name '*.js' \) \) -printf '%f\n' | sort
  )
}

write_managed_manifest() {
  helper managed-write "$managed_manifest" "${extension_names[@]}"
}

web_access_version() {
  helper package-version "$web_access_destination"
}

web_access_status() {
  helper web-access-status "$pi_settings" "$web_access_package" "$web_access_destination"
}

if $check_only; then
  echo "workspace root: $workspace_root"
  echo "skills repository: $skills_repo"
  echo "local memory: $memory_status"
  if [[ -L "$kuberc_dir" ]]; then
    echo "kuberc: unmanaged (preserved)"
  elif [[ -L "$kuberc_destination" && "$(readlink -f -- "$kuberc_destination")" == "$kuberc_source" ]]; then
    echo "kuberc: ready"
  elif [[ -e "$kuberc_destination" || -L "$kuberc_destination" ]]; then
    echo "kuberc: unmanaged (preserved)"
  else
    echo "kuberc: missing"
  fi
  [[ -L "$agents_destination" ]] && echo "AGENTS link: ready" || echo "AGENTS link: missing"
  [[ -L "$skills_destination" ]] && echo "skills link: ready" || echo "skills link: missing"
  if command -v pi >/dev/null 2>&1; then
    echo "pi: $(command -v pi)"
  else
    echo "pi: not found"
  fi
  for extension_name in "${extension_names[@]}"; do
    extension_source="$extensions_source/$extension_name"
    extension_destination="$extensions_destination/$extension_name"
    label="Pi extension ($extension_name)"
    [[ "$extension_name" != shared ]] || label="Pi shared helpers"
    if [[ ! -d "$extension_destination" ]]; then
      echo "$label: missing"
    elif diff -qr -- "$extension_source" "$extension_destination" >/dev/null; then
      echo "$label: ready"
    else
      echo "$label: drifted"
    fi
  done
  while IFS= read -r extension_name; do
    echo "Pi extension ($extension_name): unmanaged (preserved)"
  done < <(find_unmanaged_extensions)
  if [[ -f "$extensions_destination/package.json" && -f "$extensions_destination/package-lock.json" ]] &&
     cmp -s -- "$dependencies_manifest" "$extensions_destination/package.json" &&
     cmp -s -- "$skills_repo/package-lock.json" "$extensions_destination/package-lock.json"; then
    echo "Pi extension manifest: ready"
  else
    echo "Pi extension manifest: drifted"
  fi
  if ! helper has-dependencies "$dependencies_manifest"; then
    echo "Pi extension dependencies: none"
  elif [[ -d "$extensions_destination/node_modules" ]]; then
    echo "Pi extension dependencies: present"
  else
    echo "Pi extension dependencies: missing"
  fi
  echo "Pi package (pi-web-access@$(web_access_version)): $(web_access_status)"
  exit 0
fi

check_destination() {
  local destination="$1"
  local source="$2"

  if [[ -L "$destination" ]]; then
    if [[ "$(readlink -f -- "$destination")" == "$source" ]]; then
      return 0
    fi

    echo "error: refusing to replace existing symlink: $destination" >&2
    return 1
  fi

  if [[ -e "$destination" ]]; then
    echo "error: refusing to replace existing path: $destination" >&2
    return 1
  fi
}

check_destination "$agents_destination" "$agents_source"

if [[ -L "$agents_dir" ]] || [[ -e "$agents_dir" && ! -d "$agents_dir" ]]; then
  echo "error: .agents must be a directory: $agents_dir" >&2
  exit 1
fi

if [[ -d "$agents_dir" ]]; then
  check_destination "$skills_destination" "$skills_source"
  if [[ ! -w "$agents_dir" ]]; then
    echo "error: .agents directory is not writable: $agents_dir" >&2
    exit 1
  fi
elif [[ ! -w "$workspace_root" ]]; then
  echo "error: workspace root is not writable: $workspace_root" >&2
  exit 1
fi

# Fail prerequisite checks before touching managed workspace links or extensions.
if $pi_local; then
  if [[ -L "$kuberc_dir" || ( -e "$kuberc_dir" && ! -d "$kuberc_dir" ) ]]; then
    echo "error: .kube must be a non-symlink directory: $kuberc_dir" >&2
    exit 1
  fi
  check_destination "$kuberc_destination" "$kuberc_source"
  if [[ -L "$extensions_destination" ]]; then
    echo "error: refusing symlinked extensions directory" >&2
    exit 1
  fi
  for extension_name in "${extension_names[@]}"; do
    target="$extensions_destination/$extension_name"
    if [[ -e "$target" || -L "$target" ]] && ! is_managed_extension "$extension_name"; then
      echo "error: refusing to overwrite unmanaged extension: $target" >&2
      exit 1
    fi
  done
  if ! command -v npm >/dev/null 2>&1; then
    echo "error: npm is required to install Pi extension dependencies" >&2
    exit 1
  fi
  if ! command -v pi >/dev/null 2>&1; then
    echo "error: pi is required to install project-local packages" >&2
    exit 1
  fi
fi

create_link() {
  local destination="$1"
  local source="$2"
  local relative_source

  relative_source="$(realpath --relative-to="$(dirname -- "$destination")" "$source")"
  ln -s -- "$relative_source" "$destination"
  echo "initialized: $destination -> $relative_source"
}

if [[ ! -d "$agents_dir" ]]; then
  mkdir -- "$agents_dir"
fi

# Preflight above proves both paths are either absent or managed links. Rebuild
# them on every install so the result never depends on stale symlink text.
[[ -L "$agents_destination" ]] && rm -- "$agents_destination"
[[ -L "$skills_destination" ]] && rm -- "$skills_destination"
create_link "$agents_destination" "$agents_source"
create_link "$skills_destination" "$skills_source"

if $pi_local; then
  node "$script_dir/work.ts" --workspace-root "$workspace_root" init >/dev/null
  echo "local memory: ready ($pi_dir/work)"
  mkdir -p -- "$kuberc_dir"
  if [[ ! -L "$kuberc_destination" ]]; then
    create_link "$kuberc_destination" "$kuberc_source"
  fi
  mkdir -p -- "$extensions_destination"

  # Remove only managed paths; new names were checked for collisions above.
  printf '%s\n' "${managed_extension_names[@]}" "${extension_names[@]}" | sort -u |
    while IFS= read -r extension_name; do
      [[ -n "$extension_name" ]] || continue
      extension_destination="$extensions_destination/$extension_name"
      if [[ -e "$extension_destination" || -L "$extension_destination" ]]; then
        rm -rf -- "$extension_destination"
        echo "Pi extension removed for reinstall: $extension_destination"
      fi
    done

  for extension_name in "${extension_names[@]}"; do
    extension_source="$extensions_source/$extension_name"
    extension_destination="$extensions_destination/$extension_name"
    cp -a -- "$extension_source" "$extension_destination"
    echo "Pi extension installed: $extension_destination"
  done

  # Record ownership before network installs so an interrupted setup can retry.
  write_managed_manifest
  echo "Pi managed manifest written: $managed_manifest"
  rm -rf -- "$extensions_destination/node_modules"
  rm -f -- "$extensions_destination/package.json" "$extensions_destination/package-lock.json"
  cp -- "$dependencies_manifest" "$extensions_destination/package.json"
  cp -- "$skills_repo/package-lock.json" "$extensions_destination/package-lock.json"
  (cd "$extensions_destination" && npm ci --omit=dev --omit=peer --ignore-scripts)
  echo "Pi extension dependencies installed: $extensions_destination/node_modules"

  # Migrate workspaces initialized by the former package-registration flow.
  # Preserve all unrelated project settings and fail rather than overwrite invalid JSON.
  if [[ -f "$pi_settings" ]]; then
    relative_package="$(realpath --relative-to="$pi_dir" "$skills_repo")"
    helper unregister-package "$pi_settings" "$relative_package"
    echo "Pi package registration removed: $pi_settings -> $relative_package"
  fi

  (cd "$workspace_root" && pi install -l "$web_access_package")
  helper register-web-access "$pi_settings" "$web_access_package"
  if [[ "$(web_access_status)" != "ready" ]]; then
    echo "error: parent-session Pi package is not ready after install: $web_access_package" >&2
    exit 1
  fi
  echo "Pi package ready for parent-session use: $web_access_package"
fi
