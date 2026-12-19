#!/usr/bin/env bash
# One-shot, idempotent installer for this Karabiner + Hammerspoon + iTerm setup.
# Safe to re-run; anything it replaces is backed up with a timestamp suffix.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TS="$(date +%Y%m%d-%H%M%S)"

say()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mwarn:\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "macOS only."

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
OLD_BREW="/opt/homebrew"
BREW_PREFIX="$({ command -v brew >/dev/null && brew --prefix; } || echo /opt/homebrew)"
if [ "$REPO" != "$OLD_REPO" ] || [ "$BREW_PREFIX" != "$OLD_BREW" ]; then
        say "Personalizing paths (repo: $REPO, brew: $BREW_PREFIX)"
        for f in "$REPO"/iterm/*.json "$REPO"/iterm/*.lua "$REPO"/profiles/*.ts "$REPO"/utils.ts; do
                sed -i '' -e "s|$OLD_REPO|$REPO|g" -e "s|$OLD_BREW/bin|$BREW_PREFIX/bin|g" "$f"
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

# tmux and zsh: desk leans on both (the status bar's mode readout, direnv's
# hook that runs each project's .envrc), so they live here too.
link "$REPO/tmux/tmux.conf" "$HOME/.tmux.conf"
link "$REPO/zsh/zshrc" "$HOME/.zshrc"

# nvim: the whole config (nvim/), and the global git ignore that keeps each
# project's .nvim.lua (nvim/lua/project.lua) out of that project's commits.
link "$REPO/nvim" "$HOME/.config/nvim"
mkdir -p "$HOME/.config/git"
link "$REPO/git/ignore" "$HOME/.config/git/ignore"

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
  6. ~/.tmux.conf and ~/.zshrc are now links to tmux/tmux.conf and
     zsh/zshrc (the previous files, if any, are in the backup folder).
     Open a new shell, and `tmux source-file ~/.tmux.conf` in a running tmux.

Customize keybindings in profiles/*.ts, then `yarn watch` while iterating.
EOF
