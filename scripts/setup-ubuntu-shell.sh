#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
install_tools=false
bashrc=${HOME}/.bashrc
while (($#)); do
    case $1 in
        --install-tools) install_tools=true; shift ;;
        --bashrc) [[ $# -ge 2 ]] || { echo 'Missing --bashrc path' >&2; exit 2; }; bashrc=$2; shift 2 ;;
        --help|-h)
            printf '%s\n' 'Usage: bash scripts/setup-ubuntu-shell.sh [--install-tools] [--bashrc PATH]' \
                'Default: update only a managed cosmetics block; preserve other Bash settings.' \
                '--install-tools: user-operated Ubuntu installer; requires sudo and network.'
            exit 0 ;;
        *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
    esac
done

if ! node -e 'process.exit(process.features.typescript ? 0 : 1)' 2>/dev/null; then
    echo 'Node.js with native TypeScript support is required to safely update bashrc.' >&2
    exit 1
fi

if $install_tools; then
    [[ $(id -u) != 0 ]] || { echo 'Run as a normal user, not root.' >&2; exit 1; }
    # System metadata only; no cloud credentials or context changes.
    source /etc/os-release
    [[ ${ID:-} == ubuntu ]] || { echo 'Tool installation supports Ubuntu only.' >&2; exit 1; }
    sudo apt-get update
    sudo apt-get install -y build-essential procps curl file git ca-certificates gnupg
    if ! [[ -x /home/linuxbrew/.linuxbrew/bin/brew ]]; then
        installer=$(mktemp)
        trap 'rm -f "$installer"' EXIT
        curl --fail --show-error --location https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$installer"
        bash "$installer"
        rm -f "$installer"
        trap - EXIT
    fi
    brew=/home/linuxbrew/.linuxbrew/bin/brew
    [[ -x $brew ]] || { echo 'Expected Linux Homebrew prefix is missing.' >&2; exit 1; }
    for formula in git kubernetes-cli kubectx kube-ps1 helm hashicorp/tap/terraform; do
        if ! "$brew" list --versions "$formula" >/dev/null 2>&1; then
            "$brew" install "$formula"
        fi
    done
    if [[ ! -s ${NVM_DIR:-$HOME/.nvm}/nvm.sh ]]; then
        installer=$(mktemp)
        trap 'rm -f "$installer"' EXIT
        curl --fail --show-error --location https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.7/install.sh -o "$installer"
        PROFILE=/dev/null bash "$installer"
        rm -f "$installer"
        trap - EXIT
    fi
    if ! command -v gcloud >/dev/null 2>&1; then
        # Dedicated managed repository files; never configure or authenticate gcloud.
        key=$(mktemp)
        trap 'rm -f "$key"' EXIT
        curl --fail --show-error --location https://packages.cloud.google.com/apt/doc/apt-key.gpg -o "$key"
        sudo gpg --dearmor --yes -o /usr/share/keyrings/pi-agent-google-cloud.gpg "$key"
        printf '%s\n' 'deb [signed-by=/usr/share/keyrings/pi-agent-google-cloud.gpg] https://packages.cloud.google.com/apt cloud-sdk main' |
            sudo tee /etc/apt/sources.list.d/pi-agent-google-cloud.list >/dev/null
        rm -f "$key"
        trap - EXIT
        sudo apt-get update
        sudo apt-get install -y google-cloud-cli
    fi
fi

node "$root/scripts/bashrc.ts" "$bashrc"
