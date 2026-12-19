---
name: tmux-envrc-setup
description: Create a .envrc file that automatically bootstraps a project-specific tmux session when you cd into a directory. Use this skill whenever a user asks to set up a tmux session for a project, wants to auto-attach to tmux on cd, mentions .envrc with tmux, wants windows pre-configured with project commands (like watch scripts, editors, or CLIs), or asks how to make their terminal environment launch automatically. Trigger even if the user just says something like "set up tmux for this project" or "make it so tmux opens when I enter this folder."
tools: Read, Write, Bash
---

# Tmux + .envrc Project Bootstrap

This skill creates a `.envrc` at a project's root that describes its tmux session: a name and a set of named windows, each running a command.

It lives in the desk repo (`~/github/desk/skills/`, linked into `~/.claude/skills` by `setup.sh`) because desk is what reads the file afterwards. Edit it there.

## Who runs the file

Three things, so the file has to work for all of them:

1. **direnv**, on `cd` into the project: creates the session if it is missing, then attaches (or switches the client when already inside tmux).
2. **Desk's Projects list** (Raycast, `Hyper+R P`; `raycast/src/registry.ts`) and **`Hyper+J N`** (`tmux/sessions.py new`): each sources the file in plain bash with tmux's `attach` and `switch-client` turned into no-ops, so the session is built in the background and then switched to like any other.
3. **`Hyper+J`** (`tmux/sessions.py list`): only reads its `SESSION=` line to know which session the project owns, and so which key it has.

## The contract

These are what desk relies on. Keep every one.

- **`SESSION="<name>"` is a literal, at the start of a line**, before anything else uses it. Desk finds it with `^SESSION="?([^"\n]+)"?`; a computed name (`SESSION=$(basename "$PWD")`) is invisible to it.
- **The name has no `.`, `:` or spaces** (tmux does not allow the first two in a session name) **and no other project uses it.** Check with `grep -h '^SESSION=' ~/Documents/Programming/*/.envrc ~/github/*/.envrc`.
- **Every tmux target is exact: `"=${SESSION}"`, braces included.** Without the `=`, tmux matches by prefix, so a running `desktop` makes `has-session -t desk` succeed and the session is never created. The braces keep `$SESSION:edit` from being read as a variable modifier.
- **The file ends by calling `tmux attach` / `tmux switch-client` by name.** Desk stubs out exactly those two; an absolute path to tmux, or `exec`, gets past the stub and moves the user's terminal while a session is being built in the background.
- **The session block is plain bash.** direnv's stdlib (`use asdf`, `layout python`, `PATH_add`) does not exist when desk sources the file. Put such lines above the session block: they fail harmlessly there, and nothing in the block may depend on them.
- **Creation is idempotent**: everything that builds the session sits inside the `has-session` check.

## Before writing the file

Gather context from the conversation or by asking:

- **What is the project?** Use the directory name as the session name unless it breaks a rule above.
- **What commands should run in each window?** Common patterns:
  - A build watcher (`yarn watch`, `cargo watch`, `npm run dev`)
  - An editor (`nvim <entrypoint>`, `nvim .`)
  - A REPL or CLI (`claude --continue`, `python`, `rails console`)
  - A test runner
- **What are the key files?** Read `package.json`, `Cargo.toml`, etc. to infer the right commands if not told.

If the user hasn't specified windows/commands, make reasonable defaults based on the project type and ask for confirmation before writing.

## Template

```bash
SESSION="<project-name>"

# Only create the session if it doesn't already exist
if ! tmux has-session -t "=${SESSION}" 2>/dev/null; then
  # Window 1: <purpose>
  tmux new-session -d -s "$SESSION" -n "<window-name>" -c "$PWD"
  tmux send-keys -t "=${SESSION}:<window-name>" "<command>" Enter

  # Window 2: <purpose>
  tmux new-window -t "=${SESSION}:" -n "<window-name>" -c "$PWD"
  tmux send-keys -t "=${SESSION}:<window-name>" "<command>" Enter

  # Add more windows as needed...
fi

# Attach or switch to the session
if [[ -z "$TMUX" ]]; then
  tmux attach -t "=${SESSION}"
else
  tmux switch-client -t "=${SESSION}"
fi
```

## Key implementation details

- **`-c "$PWD"`**: every window starts in the project, wherever direnv or desk triggered from.
- **`-d`**: the session is created detached so the remaining windows can be set up before anything attaches.
- **`new-window -t "=${SESSION}:"`**: the trailing colon means "this session, next free window".
- **`new-session -s "$SESSION"`** takes the bare name: `-s` names a session, it is not a target.
- **Attach vs switch**: `tmux attach` outside tmux, `tmux switch-client` inside it; `$TMUX` tells which.

## Extras

Non-tmux setup goes above the session block:

- **Symlinks**: e.g. linking a repo's config directory into `$HOME`
- **Environment variables**: `export FOO=bar`
- **direnv stdlib**: `use asdf`, `layout python`, `PATH_add bin` (see the contract: direnv only)

## After writing the file

1. Tell the user to run `direnv allow` in the project: direnv will not execute an `.envrc` until it is allowed. (If direnv is missing: `brew install direnv`; the hook is already in desk's `zsh/zshrc`.)
2. Tell them where it now shows up, with nothing more to do:
   - **Raycast → Projects** (`Hyper+R P`), if the folder is under `~/Documents/Programming` or `~/github`; Enter builds the session and switches to it.
   - **`Hyper+J N`**, while the session is not running, then **`Hyper+J <key>`** once it is. The key is assigned the first time the name is seen and never changes; `python3 ~/github/desk/tmux/sessions.py projects` prints it.
3. A project elsewhere on disk needs a hand-added entry in `~/Library/Application Support/desk/projects.json`.

## Example (desk itself)

```bash
SESSION="desk"

if ! tmux has-session -t "=${SESSION}" 2>/dev/null; then
  # Window 1: build watcher
  tmux new-session -d -s "$SESSION" -n "watch" -c "$PWD"
  tmux send-keys -t "=${SESSION}:watch" "yarn watch" Enter

  # Window 2: editor on the entry point
  tmux new-window -t "=${SESSION}:" -n "edit" -c "$PWD"
  tmux send-keys -t "=${SESSION}:edit" "nvim rules.ts" Enter

  # Window 3: Claude Code
  tmux new-window -t "=${SESSION}:" -n "claude" -c "$PWD"
  tmux send-keys -t "=${SESSION}:claude" "claude --continue" Enter
fi

if [[ -z "$TMUX" ]]; then
  tmux attach -t "=${SESSION}"
else
  tmux switch-client -t "=${SESSION}"
fi
```
