# desk

My whole working surface on a Mac, in one repo: the keyboard layer, the wheel
that shows it, tmux sessions and projects one chord away, floating scratch
windows, the editor and shell config behind them, and a log of what actually
gets used. One `setup.sh` puts all of it on a new machine.

> **Fair warning: this is built to be run by an LLM.** Almost all of it was
> written, and is changed day to day, by telling Claude Code what I want.
> `AGENTS.md` is the real manual, and it is written for the agent. You can edit
> everything by hand, but the pieces are many and wired to each other (a
> binding touches the keymap, the wheel data, the cheatsheet and sometimes a
> script), so doing it that way is going to be a pain. Open the repo in a
> coding agent and ask.

It started as a [Karabiner-Elements](https://karabiner-elements.pqrs.org/)
config (forked from [@mxstbr's](https://github.com/mxstbr/karabiner)) and
outgrew the name. The rule it is built around: **nothing should need looking
at.** Keys are permanent, lists are always in the same order, and the wheel is
there only until the chord is in your hands.

![Which-key HUD: hold Caps Lock and the whole Hyper layer appears as a weapon wheel](docs/hud.jpg)

*Hold Caps Lock for 400ms and the Hyper layer appears as a wheel: sublayers on
the inner ring, direct commands on the outer, each with its icon. Hold a
sublayer key and you get that sublayer's wheel instead.*

## What's in it

### Keyboard

- **Hyper sublayers** — Caps Lock is a Hyper key (⌃⌥⇧⌘): hold it, tap a
  sublayer key, tap a command key. Tapped alone it is Escape. Everything is
  declared as plain TypeScript maps in `profiles/` and compiled to
  `karabiner.json`.
- **One layer everywhere** — the Hyper layer is the same in every app. Keys
  that only make sense in one app (tmux, git and Claude Code keys in iTerm)
  appear while that app is in front, with nothing to switch.
- **Instant modes** — Reading and Trivia add bare keys on top. They are
  variables, not Karabiner profiles, so switching (`Hyper+M` then `R`/`T`,
  `Hyper+M` again to leave) is immediate and drops no keystrokes. SwiftBar
  and the tmux status bar show the current one.
- **The wheel** — hold Hyper or any sublayer key for a beat and its commands
  appear as a ring of wedges with icons, drawn by a small native Swift agent
  (`hud/`) from data generated at build time, so it cannot drift from the real
  bindings. Fast chords never see it; the wedge you hit lights up; app-specific
  bindings only show inside their app.
- **Build checks** — a key bound twice, or a binding that can never fire
  because an earlier one shadows it, stops the build.
- **Also**: `Hyper+X` app switcher (tap = ⌘Tab, hold = browse), `Hyper+=` /
  `Hyper+-` real pinch-zoom synthesized through Hammerspoon, `Hyper+Enter` Vim
  mode anywhere, `Hyper+G` daily games (add the current tab with `=`, remove
  with `-`), and a per-device grid for the 12 thumb buttons of a Razer Naga V2
  HyperSpeed.

**[📋 CHEATSHEET.md](./CHEATSHEET.md)** lists every binding by mode. It is
generated from the source on every build.

### Sessions and projects

- **`Hyper+F <key>`** switches the terminal on screen to a tmux session. One
  iTerm2 window; nothing is detached or re-attached. **A session's key never
  changes**: it is assigned the first time the name is seen and kept in
  `session-keys.json`, whatever else is running.
- **`Hyper+F` tapped alone** goes back to the previous session; tap again to
  return.
- **`Hyper+F N <key>`** starts a project that has no session yet, in the
  background from its `.envrc`, and switches to it. Same key as it will have
  once running.
- **Desk, a Raycast extension** (`raycast/`): three lists, each one chord away
  — `Hyper+R C` running Claude Code sessions (working, waiting or idle, with the
  last thing each said), `Hyper+R T` tmux sessions, `Hyper+R P` every project
  under `~/Documents/Programming` and `~/github`. Enter goes there, building
  the session first if needed. The first two are also Raycast home-screen
  widgets. New project folders appear on their own.
- **`skills/tmux-envrc-setup`** is the Claude Code skill that writes a
  project's `.envrc` in the shape all of the above read.

### Floating windows

Small nvim windows that drop over anything, full-screen apps included (iTerm
hotkey windows):

- **`Hyper+E` scratchpad** — wipes itself after 5 idle minutes.
- **`Hyper+I` idea capture** — a fresh timestamped note per summon, saved into
  an Obsidian vault folder when the window loses focus. Empty ones are not
  written.
- **`Hyper+T` todo** — one persistent `todo.md` in the vault, autosaved, and
  reloaded if Obsidian changed it.

### Editor and shell

- **`nvim/`** is the whole Neovim config. Its registers are separate from the
  macOS clipboard (`<leader>y` / `<leader>p` cross over).
- **Per-project nvim** — a project adds its own keys with a `.nvim.lua` at its
  root, under rules the main config enforces (`nvim/lua/project.lua`): keys
  only under `,`, and `r t b n o` mean Run, Test, Build, Next, Open in every
  project. `:ProjectEdit` creates the file. A global git ignore (`git/ignore`)
  keeps these files out of each project's commits.
- **`tmux/tmux.conf`** and **`zsh/`** are the real `~/.tmux.conf`, `~/.zshrc`,
  `~/.zprofile` and `~/.zshenv`.

### Logs

Both stay on the machine, in `~/Library/Application Support/desk/`.

- **`yarn usage [days]`** — which bindings get pressed and which never do.
  Binding names only; nothing typed is recorded.
- **`yarn activity [days]`** — time per app, time on distractions, and
  stretches of unbroken work with where each break went. Window titles are
  logged verbatim.

## Requirements

- macOS, [Karabiner-Elements](https://karabiner-elements.pqrs.org/), Node.js +
  yarn
- Xcode Command Line Tools (`xcode-select --install`) — `swift` builds the
  wheel
- Recommended, each for a part of the above:
  - [Hammerspoon](https://www.hammerspoon.org/) — pinch-zoom, per-app modes,
    window centering, the activity log
  - [iTerm2](https://iterm2.com/) + [Neovim](https://neovim.io/) — floating
    windows; iTerm2 is also the terminal the session keys drive
  - tmux, [direnv](https://direnv.net/), fzf — sessions and the shell config
  - [Raycast](https://www.raycast.com/) 2.16+ and Node 22+ — Desk
  - [SwiftBar](https://swiftbar.app/) — menu bar mode indicator
  - [cliclick](https://github.com/BlueM/cliclick) — Reading-mode screenshot
    macros

Missing pieces are skipped with a warning: without Hammerspoon the keys still
work, without `swift` you lose the wheel (or set `HUD_RENDERER` in `utils.ts`
to `"hammerspoon"` for the older Hammerspoon-drawn one).

## Install

On a new Mac, one command takes it from nothing to working:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/asonkiya/desk/main/install.sh)"
```

It asks one question, then installs whatever is missing: the Xcode Command
Line Tools, Homebrew (after asking), every app and tool in the `Brewfile`
(Karabiner-Elements, Hammerspoon, iTerm2, Raycast, SwiftBar, node, tmux,
direnv, fzf, neovim, …), this repo into `~/desk`, and finally `setup.sh`.
Running it again later updates everything; steps already done are skipped.

The question is how much of it you want:

- **Keyboard side only** (`--keys-only`, and what pressing Enter gives you):
  the Hyper layers, the wheel, the floating windows, the session keys and the
  Raycast lists. Your shell and editor config is left alone.
- **Everything** (`--full`): the above plus this repo's zsh, tmux and nvim
  config in place of yours. Yours are moved to `~/.desk-backups/<timestamp>/`,
  not deleted.

For me: add `--everything` to either script for
`--full` with no questions asked.

Already have the tools? Clone and run `./setup.sh --keys-only` (or `--full`)
directly. `setup.sh` is idempotent and remembers the choice. It:

1. Checks dependencies and installs node modules
2. Links configs into place: `~/.config/karabiner`, `~/.hammerspoon`, the
   iTerm dynamic profiles, the SwiftBar plugin and the Claude skills; with
   `--full` also `~/.config/nvim`, `~/.tmux.conf`, the zsh files and the
   global git ignore
3. Installs two LaunchAgents: `com.desk.build` rebuilds `karabiner.json` at
   login, `com.desk.hud` builds and keeps the wheel running (log:
   `/tmp/karabiner-hud.log`)
4. Installs the Desk extension into Raycast
5. Runs the first build and reloads Karabiner and Hammerspoon

Then follow the printed steps. They are the parts macOS will not let a script
do: approving Karabiner's and Hammerspoon's permission prompts, adding the
Raycast widgets, and choosing "Always Run Command" the first time each
`Hyper+R` chord is pressed.

**Making it yours.** The bindings open my apps and the paths are mine. The
places to change first: `profiles/normal.ts` (which app each key opens),
`hammerspoon/apps.lua` (which apps switch mode), `VAULT` in `iterm/ideas.lua`
and `TODO` in `iterm/todo.lua` (the Obsidian vault), and `ROOTS` in
`tmux/sessions.py` and `raycast/src/registry.ts` (where your projects live).
A binding for an app you do not have only prints a build warning.

Nothing in the repo names a machine (commands reach it through the
`~/.config/karabiner` link and `$HOME`), so an untouched clone stays clean and
`install.sh` can update it. Once you change bindings, the generated
`karabiner.json` and `CHEATSHEET.md` change with them: fork it, or expect to
merge.

## Changing things

```sh
yarn watch   # rebuilds karabiner.json, the cheatsheet and the wheel data on every save
```

- **Keybindings**: `profiles/normal.ts` (the Hyper layer, the same
  everywhere), `profiles/apps.ts` (keys for one app: iTerm, Godot),
  `profiles/reading.ts` / `trivia.ts` (mode-gated fragments),
  `profiles/sessions.ts` (`Hyper+F`).
- **Adding a mode**: step by step in `AGENTS.md`.
- **Floating windows**: size and hotkey in `iterm/*.json`, behaviour in
  `iterm/*.lua`. After editing a profile JSON, reload it with `touch -h` on
  its symlink in `DynamicProfiles/`; deleting and recreating the symlink makes
  iTerm drop the hotkey until it restarts.
- **Desk**: `cd raycast && npm run dev` (Node 22+) rebuilds into Raycast on
  save. A widget is an entry in `raycast/package.json` plus
  `src/widgets/<name>.tsx`.
- **Session keys and the project list** are plain JSON in
  `~/Library/Application Support/desk/` (`session-keys.json`,
  `projects.json`); edit them by hand to move a key or rename a project.
- **Another Naga**: change `NAGA_IDENTIFIERS` / `NAGA_DEVICE_SETTINGS` in
  `utils.ts` to the ids Karabiner-EventViewer shows.
- **Which-key HUD**: `hud/Sources/KarabinerHUD/Theme.swift` holds every
  number — size, ring proportions, colours, type, the 400ms hold, the 100ms
  lit flash, the 140ms step-back into the quiet state. Icons are inferred
  from what a command does (volume keys, `open -a`, URLs get their site's
  favicon, fetched once and cached under `~/Library/Caches/karabiner-hud`); add
  `icon: { symbol: "..." }` or `icon: { app: "..." }` to a command or a
  sublayer map to override, and `hud: false` to a sublayer map to keep it
  off the wheel. `HUD_RENDERER` in `utils.ts` switches back to the
  Hammerspoon wheel (`HUD_*` constants in `hammerspoon/init.lua`).

## How it fits together

`yarn build` runs `rules.ts`, which writes `karabiner.json`; `~/.config/karabiner`
is a link to the repo, so Karabiner reloads on every build. The same pass
writes `CHEATSHEET.md` and `hammerspoon/sublayers.json`, the data the wheel
draws from.

There is one Karabiner profile. Switching profiles reloads the whole config
(1–2 s, dropped keystrokes), so modes are variables checked by each rule
instead, mirrored to `/tmp/karabiner_mode_*` flag files that the indicators
read.

| Path | Role |
|---|---|
| `rules.ts`, `profiles/` | the keymap: `normal.ts` assembles it, the rest are mode-gated fragments |
| `utils.ts`, `types.ts` | sublayer generator, mode machinery, command helpers, Karabiner schema types |
| `checks.ts` | build checks (duplicate keys, bindings that can never fire) |
| `cheatsheet.ts` | generates `CHEATSHEET.md` and the wheel's data |
| `hud/` | the overlay agent: a Swift app fed by Karabiner's `send_user_command`; draws the wheel, logs usage |
| `hammerspoon/` | per-app modes, window centering, pinch-zoom, the activity log, a fallback wheel |
| `tmux/` | `sessions.py` behind `Hyper+F`, and `tmux.conf` |
| `raycast/` | Desk: session and project lists, widgets |
| `iterm/` | dynamic profiles and nvim overlays for the floating windows |
| `nvim/`, `zsh/`, `git/` | editor, shell and global git ignore |
| `skills/` | Claude Code skills, linked into `~/.claude/skills` |
| `trivia/` | the daily games list and its add/remove script |
| `indicators/` | SwiftBar mode indicator |
| `usage.ts`, `activity.ts` | the two reports |
| `install.sh`, `Brewfile`, `Brewfile.full` | new-Mac bootstrap: tools and apps, clone, then `setup.sh` |
| `setup.sh` | idempotent installer (`--keys-only` / `--full`) |

`AGENTS.md` is the detailed map of all of it.

## License

Copyright (c) 2022 Maximilian Stoiber, licensed under the
[MIT license](./LICENSE.md).
