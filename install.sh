#!/usr/bin/env bash
# desk on a new Mac, from nothing:
#
#   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/asonkiya/desk/main/install.sh)"
#
# It installs what is missing (Xcode Command Line Tools, Homebrew, the apps
# and tools in the Brewfile), clones the repo and runs its setup.sh. Safe to
# run again: every step is skipped when already done.
#
#   --keys-only | --full   passed on to setup.sh (asked when not given)
#   --everything           --full, and no questions at all
#   --dir PATH             where the repo goes (default ~/desk; DESK_DIR too)
#   --dry-run              print each step instead of doing it
set -euo pipefail

REPO_URL="https://github.com/asonkiya/desk.git"
DIR="${DESK_DIR:-$HOME/desk}"
MODE=""
DRY=false
YES=false

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mwarn:\033[0m %s\n' "$*"; }
die() {
        printf '\033[1;31merror:\033[0m %s\n' "$*" >&2
        exit 1
}
run() {
        if $DRY; then
                printf '    would run: %s\n' "$*"
        else
                "$@"
        fi
}
# Questions are read from the terminal, not stdin: stdin is the script itself
# when this is piped from curl.
ask() {
        local reply=""
        printf '%s ' "$1" >/dev/tty
        read -r reply </dev/tty || true
        printf '%s' "$reply"
}

while [ $# -gt 0 ]; do
        case "$1" in
                --full) MODE=full ;;
                --keys-only) MODE=keys ;;
                --everything)
                        MODE=full
                        YES=true
                        ;;
                --dry-run) DRY=true ;;
                --dir)
                        [ $# -ge 2 ] || die "--dir needs a path"
                        DIR="$2"
                        shift
                        ;;
                -h | --help)
                        sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
                        exit 0
                        ;;
                *) die "unknown option: $1 (try --help)" ;;
        esac
        shift
done

[ "$(uname -s)" = "Darwin" ] || die "macOS only."

# Run from inside a clone: use that clone.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
if [ -n "$HERE" ] && [ -f "$HERE/setup.sh" ] && [ -f "$HERE/rules.ts" ]; then
        DIR="$HERE"
fi

# --- what to install --------------------------------------------------------
if [ -z "$MODE" ] && [ -f "$DIR/.desk-mode" ]; then
        MODE="$(cat "$DIR/.desk-mode")"
fi
if [ -z "$MODE" ]; then
        cat <<'EOF'

desk can be installed two ways:

  k  keyboard side only: the Hyper key layers, the wheel, the floating
     windows, tmux session keys and the Raycast lists. Your shell and editor
     config is left alone.
  f  everything: the above, plus this repo's zsh, tmux and nvim config in
     place of yours (yours are moved to ~/.desk-backups, not deleted).

EOF
        case "$(ask 'Which? [k/f]')" in
                f | F | full) MODE=full ;;
                *) MODE=keys ;;
        esac
fi
say "Installing desk ($MODE) into $DIR"

# --- Xcode Command Line Tools: git, make, swift -----------------------------
if ! xcode-select -p >/dev/null 2>&1; then
        say "Installing the Xcode Command Line Tools (a system dialog opens: click Install)"
        run xcode-select --install || true
        if ! $DRY; then
                until xcode-select -p >/dev/null 2>&1; do sleep 5; done
        fi
fi

# --- Homebrew ---------------------------------------------------------------
BREW=""
for b in "$(command -v brew || true)" /opt/homebrew/bin/brew /usr/local/bin/brew; do
        if [ -n "$b" ] && [ -x "$b" ]; then
                BREW="$b"
                break
        fi
done
if [ -z "$BREW" ]; then
        say "Homebrew is not installed. It is what installs everything else."
        if $YES; then
                export NONINTERACTIVE=1 # Homebrew's installer: no "press RETURN"
        else
                case "$(ask 'Install it now with its official installer (asks for your password)? [y/n]')" in
                        y | Y | yes) ;;
                        *) die "Homebrew is required: https://brew.sh" ;;
                esac
        fi
        run /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
        for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do
                [ -x "$b" ] && BREW="$b" && break
        done
        $DRY && BREW="${BREW:-brew}"
        [ -n "$BREW" ] || die "Homebrew did not install."
fi
if ! $DRY || [ -x "$BREW" ]; then
        eval "$("$BREW" shellenv)"
fi

# --- the repo ---------------------------------------------------------------
if [ -d "$DIR/.git" ]; then
        say "Updating $DIR"
        run git -C "$DIR" pull --ff-only || warn "could not fast-forward $DIR (local changes?) — carrying on with what is there"
elif [ -e "$DIR" ]; then
        die "$DIR exists and is not a desk clone. Move it, or pass --dir."
else
        say "Cloning into $DIR"
        run git clone "$REPO_URL" "$DIR"
fi

# --- apps and tools ---------------------------------------------------------
# Already-installed things are left at the version they are.
export HOMEBREW_BUNDLE_NO_UPGRADE=1
say "Installing apps and tools (Brewfile)"
run "$BREW" bundle --no-upgrade --file "$DIR/Brewfile" || warn "some Brewfile entries failed — setup.sh will say what is still missing"
if [ "$MODE" = full ]; then
        say "Installing the shell and editor tools (Brewfile.full)"
        run "$BREW" bundle --no-upgrade --file "$DIR/Brewfile.full" || warn "some Brewfile.full entries failed"
fi

# --- desk itself ------------------------------------------------------------
say "Running setup.sh"
if [ "$MODE" = full ]; then
        run "$DIR/setup.sh" --full
else
        run "$DIR/setup.sh" --keys-only
fi

cat <<EOF

desk is installed in $DIR.
The steps printed above need you (permission prompts, Raycast widgets).
To update later:  $DIR/install.sh
EOF
