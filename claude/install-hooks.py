#!/usr/bin/env python3
"""Register claude/state-hook.py in ~/.claude/settings.json (or take it out).

    install-hooks.py            add the hooks (safe to re-run)
    install-hooks.py --remove   remove them again
    install-hooks.py --print    show what would be added, change nothing

Only the `hooks` key is touched, and in it only entries whose command names
state-hook.py; everything else in the file, other hooks included, is kept as
it is. The previous file is copied to settings.json.desk-backup first.
"""
import json
import os
import shutil
import sys

SETTINGS = os.path.expanduser("~/.claude/settings.json")
# Reached through the ~/.config/karabiner link, like every binding: no machine path.
HOOK = '"$HOME/.config/karabiner/claude/state-hook.py"'
# PostToolUse fires for every tool call in every session, so it only starts
# python when some session is actually marked as asking.
IF_ASKING = 'ls "$HOME/Library/Application Support/desk/claude-state/"*.asking >/dev/null 2>&1 && ' + HOOK + "; exit 0"


def entry(command, matcher=None):
    e = {"hooks": [{"type": "command", "command": command, "async": True, "timeout": 10}]}
    if matcher:
        e = {"matcher": matcher, **e}
    return e


WANTED = {
    "UserPromptSubmit": [entry(HOOK)],
    "PermissionRequest": [entry(HOOK)],
    "PreToolUse": [entry(HOOK, "AskUserQuestion|ExitPlanMode")],
    "Notification": [entry(HOOK, "permission_prompt|elicitation_dialog|agent_needs_input")],
    "PostToolUse": [entry(IF_ASKING)],
    "PostToolUseFailure": [entry(IF_ASKING)],
    "Stop": [entry(HOOK)],
    "SessionEnd": [entry(HOOK)],
}


def ours(e):
    return any("state-hook.py" in h.get("command", "") for h in e.get("hooks", []))


def main():
    if "--print" in sys.argv:
        print(json.dumps({"hooks": WANTED}, indent=2))
        return
    settings = json.load(open(SETTINGS)) if os.path.exists(SETTINGS) else {}
    hooks = settings.setdefault("hooks", {})
    for event in list(hooks):
        hooks[event] = [e for e in hooks[event] if not ours(e)]
        if not hooks[event]:
            del hooks[event]
    if "--remove" not in sys.argv:
        for event, entries in WANTED.items():
            hooks.setdefault(event, []).extend(entries)
    if not hooks:
        del settings["hooks"]
    if os.path.exists(SETTINGS):
        shutil.copy2(SETTINGS, SETTINGS + ".desk-backup")
    with open(SETTINGS, "w") as f:
        json.dump(settings, f, indent=2)
        f.write("\n")
    print(("removed from " if "--remove" in sys.argv else "installed in ") + SETTINGS)


main()
