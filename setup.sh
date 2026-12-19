#!/usr/bin/env bash
# One-shot, idempotent installer for desk: Karabiner, the HUD, Hammerspoon,
# iTerm windows, tmux/zsh/nvim config, the Raycast extension and Claude skills.
# Safe to re-run; anything it replaces is backed up with a timestamp suffix.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TS="$(date +%Y%m%d-%H%M%S)"

say()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mwarn:\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "macOS only."

# --- what to install --------------------------------------------------------
#   --keys-only   the keyboard side: Karabiner, the wheel, Hammerspoon, the
#                 floating windows, the session keys, the Raycast extension.
#                 Your own shell and editor config is left alone.
#   --full        all of that plus this repo's zsh, tmux, nvim and global git
#                 ignore in place of yours (yours go to the backup folder).
# The choice is remembered in .desk-mode, so a re-run needs no flag.
MODE=""
for arg in "$@"; do
        case "$arg" in
                --full | --everything) MODE=full ;;
                --keys-only) MODE=keys ;;
                -h | --help)
                        sed -n '/^# --- what to install/,/^MODE=""/p' "${BASH_SOURCE[0]}" | sed -e '1d' -e '$d' -e 's/^# \{0,1\}//'
                        exit 0
                        ;;
                *) die "unknown option: $arg (try --help)" ;;
        esac
done
MODE_FILE="$REPO/.desk-mode"
[ -z "$MODE" ] && [ -f "$MODE_FILE" ] && MODE="$(cat "$MODE_FILE")"
if [ -z "$MODE" ]; then
        if [ -t 0 ]; then
                printf 'Install (k) the keyboard side only, or (f) everything including zsh, tmux and nvim config? [k/f] '
                read -r answer
                case "$answer" in f | F | full) MODE=full ;; *) MODE=keys ;; esac
        else
                MODE=keys
        fi
fi
[ "$MODE" = full ] || [ "$MODE" = keys ] || die "bad mode \"$MODE\" in $MODE_FILE (full or keys)"
echo "$MODE" >"$MODE_FILE"
FULL=false
[ "$MODE" = full ] && FULL=true
say "Mode: $MODE"

# --- dependencies -----------------------------------------------------------
say "Checking dependencies"
command -v node >/dev/null || die "node not found — install Node.js (brew install node, or nvm)."
command -v yarn >/dev/null || die "yarn not found — corepack enable, or npm install -g yarn."
[ -d "/Applications/Karabiner-Elements.app" ] \
        || warn "Karabiner-Elements.app not found — install from https://karabiner-elements.pqrs.org/"
HAVE_HS=false
[ -d "/Applications/Hammerspoon.app" ] && HAVE_HS=true
$HAVE_HS || warn "Hammerspoon.app not found (which-key HUD, pinch-zoom, mode auto-switching, window centering) — brew install --cask hammerspoon"
command -v cliclick >/dev/null \
        || warn "cliclick not found (Reading-mode screenshot-drag macros) — brew install cliclick"
HAVE_SWIFT=false
xcode-select -p >/dev/null 2>&1 && command -v swift >/dev/null && HAVE_SWIFT=true
$HAVE_SWIFT || warn "swift not found (xcode-select --install) — the native which-key HUD (hud/) can't be built; set HUD_RENDERER to \"hammerspoon\" in utils.ts for the Hammerspoon fallback"
for t in tmux direnv fzf; do
        command -v "$t" >/dev/null || warn "$t not found (zsh/zshrc and the tmux session keys use it) — brew install $t"
done
HAVE_ITERM=false
[ -d "/Applications/iTerm.app" ] && HAVE_ITERM=true
$HAVE_ITERM || warn "iTerm.app not found — the floating scratchpad (Hyper+E) and idea capture (Hyper+I) need it."
command -v nvim >/dev/null || warn "nvim not found — the scratchpad/ideas windows run nvim."

say "Installing node dependencies"
(cd "$REPO" && yarn install --silent --non-interactive >/dev/null)

# --- personalize hardcoded absolute paths -----------------------------------
# The committed files carry the author's repo path and Apple-Silicon brew
# prefix; rewrite them for this machine. No-op when they already match.
OLD_REPO="/Users/aryaman/github/desk"
OLD_HOME="/Users/aryaman"
OLD_BREW="/opt/homebrew"
BREW_PREFIX="$({ command -v brew >/dev/null && brew --prefix; } || echo /opt/homebrew)"
if [ "$REPO" != "$OLD_REPO" ] || [ "$BREW_PREFIX" != "$OLD_BREW" ] || [ "$HOME" != "$OLD_HOME" ]; then
        say "Personalizing paths (repo: $REPO, brew: $BREW_PREFIX)"
        for f in "$REPO"/iterm/*.json "$REPO"/iterm/*.lua "$REPO"/profiles/*.ts "$REPO"/utils.ts; do
                sed -i '' -e "s|$OLD_REPO|$REPO|g" -e "s|$OLD_HOME/|$HOME/|g" -e "s|$OLD_BREW/bin|$BREW_PREFIX/bin|g" "$f"
        done
fi

# --- symlinks (with backups) ------------------------------------------------
# Backups go to a dedicated folder, NOT next to the original: some link
# destinations are watched directories (e.g. SwiftBar's plugin folder, which
# executes every executable file in it — a sibling backup would show up as a
# duplicate menubar item).
BACKUP_DIR="$HOME/.desk-backups/$TS"
link() {
        local target="$1" linkpath="$2"
        if [ -L "$linkpath" ] && [ "$(readlink "$linkpath")" = "$target" ]; then
                return # already correct
        fi
        if [ -e "$linkpath" ] || [ -L "$linkpath" ]; then
                mkdir -p "$BACKUP_DIR"
                mv "$linkpath" "$BACKUP_DIR/$(basename "$linkpath")"
                warn "existing $(basename "$linkpath") moved to $BACKUP_DIR/"
        fi
        ln -s "$target" "$linkpath"
        say "Linked $linkpath -> $target"
}

say "Linking configs"
mkdir -p "$HOME/.config"
link "$REPO" "$HOME/.config/karabiner"
link "$REPO/hammerspoon" "$HOME/.hammerspoon"

# The author's own shell and editor config: only with --full.
if $FULL; then
        # tmux and zsh: the status bar's mode readout, and direnv's hook that
        # runs each project's .envrc.
        link "$REPO/tmux/tmux.conf" "$HOME/.tmux.conf"
        link "$REPO/zsh/zshrc" "$HOME/.zshrc"
        link "$REPO/zsh/zprofile" "$HOME/.zprofile"
        link "$REPO/zsh/zshenv" "$HOME/.zshenv"

        # nvim: the whole config (nvim/), and the global git ignore that keeps
        # each project's .nvim.lua (nvim/lua/project.lua) out of its commits.
        link "$REPO/nvim" "$HOME/.config/nvim"
        mkdir -p "$HOME/.config/git"
        link "$REPO/git/ignore" "$HOME/.config/git/ignore"
fi

# Claude Code skills that write what desk reads (tmux-envrc-setup: the .envrc
# behind Hyper+J N and the Projects list).
mkdir -p "$HOME/.claude/skills"
for d in "$REPO"/skills/*/; do
        link "${d%/}" "$HOME/.claude/skills/$(basename "$d")"
done

# The `hs` CLI: Karabiner's one-off chords (zoom, floating-window centering)
# call it over hs.ipc. Hammerspoon ships the binary inside the app bundle and
# normally symlinks it via hs.ipc.cliInstall(); do the same thing here so a
# fresh machine doesn't need a manual step in the Hammerspoon console.
if $HAVE_HS; then
        HS_BIN="/Applications/Hammerspoon.app/Contents/Frameworks/hs/hs"
        if [ -x "$HS_BIN" ] && [ ! -x "$BREW_PREFIX/bin/hs" ]; then
                if mkdir -p "$BREW_PREFIX/bin" 2>/dev/null && [ -w "$BREW_PREFIX/bin" ]; then
                        link "$HS_BIN" "$BREW_PREFIX/bin/hs"
                else
                        warn "$BREW_PREFIX/bin not writable — install the hs CLI from the Hammerspoon console: hs.ipc.cliInstall(\"$BREW_PREFIX\")"
                fi
        fi
fi

if $HAVE_ITERM; then
        DYN="$HOME/Library/Application Support/iTerm2/DynamicProfiles"
        mkdir -p "$DYN"
        for f in "$REPO"/iterm/*.json; do
                link "$f" "$DYN/$(basename "$f")"
        done
fi

# SwiftBar mode indicator (optional)
SWIFTBAR_DIR="$(defaults read com.ameba.SwiftBar PluginDirectory 2>/dev/null || true)"
if [ -n "$SWIFTBAR_DIR" ] && [ -d "$SWIFTBAR_DIR" ]; then
        link "$REPO/indicators/karabiner-profile.2s.sh" "$SWIFTBAR_DIR/karabiner-profile.2s.sh"
else
        say "SwiftBar not detected — skipping menubar indicator (see indicators/)"
fi

# --- login build agent ------------------------------------------------------
# Rebuilds karabiner.json at login so a git pull never leaves Karabiner
# running a stale config.
say "Installing login build LaunchAgent"
PLIST="$HOME/Library/LaunchAgents/com.desk.build.plist"
NODE_BIN="$(command -v node)"
YARN_BIN="$(command -v yarn)"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.desk.build</string>
    <key>ProgramArguments</key>
    <array>
        <string>$NODE_BIN</string>
        <string>$YARN_BIN</string>
        <string>build</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$REPO</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>$(dirname "$NODE_BIN"):/usr/bin:/bin:/usr/sbin:/sbin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/karabiner-build.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/karabiner-build.log</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

# --- overlay agent (native which-key HUD) ----------------------------------
# hud/ is a Swift package: a tiny agent that listens on Karabiner's
# send_user_command socket and draws overlays — the Hyper weapon wheel today.
# Built here (the first build fetches one dependency from GitHub) and kept
# alive by a LaunchAgent, like the build agent above. Re-run setup.sh after
# pulling changes to hud/.
HUD_BIN="$REPO/hud/.build/release/karabiner-hud"
HUD_PLIST="$HOME/Library/LaunchAgents/com.desk.hud.plist"
if $HAVE_SWIFT; then
        say "Building the native HUD (hud/)"
        if (cd "$REPO/hud" && swift build -c release >/tmp/karabiner-hud-build.log 2>&1); then
                say "Installing HUD LaunchAgent"
                cat > "$HUD_PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.desk.hud</string>
    <key>ProgramArguments</key>
    <array>
        <string>$HUD_BIN</string>
        <string>--data</string>
        <string>$REPO/hammerspoon/sublayers.json</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>ProcessType</key>
    <string>Interactive</string>
    <key>StandardOutPath</key>
    <string>/tmp/karabiner-hud.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/karabiner-hud.log</string>
</dict>
</plist>
PLIST
                launchctl bootout "gui/$(id -u)" "$HUD_PLIST" 2>/dev/null || true
                launchctl bootstrap "gui/$(id -u)" "$HUD_PLIST"
        else
                warn "HUD build failed (see /tmp/karabiner-hud-build.log) — the wheel won't show; set HUD_RENDERER to \"hammerspoon\" in utils.ts to fall back"
        fi
fi

# --- Raycast extension (Desk) ----------------------------------------------
# raycast/ is its own npm project and needs a newer Node than the build above
# (22+; Homebrew's is tried first). `ray develop` is what registers a local
# extension with Raycast; it then stays up to rebuild on save, which setup has
# no use for, so it is stopped once the first build is through. The extension
# stays installed. Widgets are added by hand afterwards (Manage Widgets).
if [ -d "/Applications/Raycast.app" ]; then
        RAY_NODE=""
        for n in "$BREW_PREFIX/bin/node" "$(command -v node)"; do
                if [ -x "$n" ] && [ "$("$n" -p 'process.versions.node.split(".")[0]')" -ge 22 ]; then
                        RAY_NODE="$n"
                        break
                fi
        done
        if [ -n "$RAY_NODE" ]; then
                say "Installing the Raycast extension (Desk)"
                RAY_LOG=/tmp/desk-raycast.log
                if (cd "$REPO/raycast" && PATH="$(dirname "$RAY_NODE"):$PATH" npm install --no-audit --no-fund >"$RAY_LOG" 2>&1); then
                        (cd "$REPO/raycast" && PATH="$(dirname "$RAY_NODE"):$PATH" exec npx ray develop >>"$RAY_LOG" 2>&1) &
                        for _ in $(seq 60); do
                                grep -q "built extension successfully" "$RAY_LOG" && break
                                sleep 1
                        done
                        grep -q "built extension successfully" "$RAY_LOG" || warn "Raycast extension did not finish building (see $RAY_LOG)"
                        pkill -INT -f "$REPO/raycast/node_modules/.bin/ray develop" 2>/dev/null || pkill -INT -f "bin/ray develop" 2>/dev/null || true
                        wait 2>/dev/null || true
                else
                        warn "npm install failed in raycast/ (see $RAY_LOG) — the Desk extension was not installed"
                fi
        else
                warn "Node 22+ not found (brew install node) — skipping the Raycast extension"
        fi
else
        say "Raycast not found — skipping the Desk extension (raycast/)"
fi

# --- build ------------------------------------------------------------------
say "Building karabiner.json"
(cd "$REPO" && yarn --silent build)

# Nudge Karabiner to reload if it's running
launchctl kickstart -k "gui/$(id -u)/org.pqrs.karabiner.karabiner_console_user_server" 2>/dev/null || true

# Reload Hammerspoon if it's already running so it picks up the linked config
# (its pathwatcher only fires on .lua edits, not on a new symlink).
if $HAVE_HS && pgrep -xq Hammerspoon && [ -x "$BREW_PREFIX/bin/hs" ]; then
        "$BREW_PREFIX/bin/hs" -t 3 -c "hs.reload()" </dev/null >/dev/null 2>&1 || true
fi

cat <<'EOF'

Done. Remaining manual steps:
  1. Open Karabiner-Elements once and approve its system extension + input
     monitoring prompts (System Settings > Privacy & Security).
  2. Open Hammerspoon, grant Accessibility, and enable "Launch at login".
     It must be running for pinch-zoom and per-app mode switching.
  3. Hold Caps Lock (or a sublayer key) for ~400ms: the which-key wheel
     should appear. If not, check /tmp/karabiner-hud.log.
  4. Optional: add iTerm to Login Items so Hyper+E / Hyper+I work right
     after boot (their hotkeys live in iTerm).
  5. Ideas capture (Hyper+I) writes to "~/Documents/Obsidian Vault/Ideas"
     and the todo list (Hyper+T) to "~/Documents/Obsidian Vault/todo.md" —
     edit VAULT in iterm/ideas.lua / TODO in iterm/todo.lua if yours differ.
  6. Raycast: add the Desk widgets in Manage Widgets, and the first time
     each Hyper+R chord is pressed choose "Always Run Command".

Customize keybindings in profiles/*.ts, then `yarn watch` while iterating.
EOF

if $FULL; then
        cat <<'EOF'

--full: ~/.zshrc, ~/.zprofile, ~/.zshenv, ~/.tmux.conf, ~/.config/nvim and
~/.config/git/ignore are now links into this repo (whatever was there is in
the backup folder). Open a new shell; `tmux source-file ~/.tmux.conf` in a
running tmux; the first nvim start installs its plugins.
EOF
else
        cat <<'EOF'

--keys-only: your shell and editor config was not touched. Two things the
session keys want from it:
  - direnv's hook in your shell (eval "$(direnv hook zsh)"), so a project's
    .envrc runs when you cd into it
  - optionally the mode readout from tmux/tmux.conf in your own ~/.tmux.conf
Re-run with --full to take this repo's zsh, tmux and nvim config as well.
EOF
fi
