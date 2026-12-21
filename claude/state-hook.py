#!/usr/bin/env python3
"""Claude Code hook: record what each session is doing, for the menubar.

Claude Code's own session file says only busy or idle, and "idle" covers both
finished and stopped at a question. This hook (registered for several events
by claude/install-hooks.py) keeps one small file per session in
    ~/Library/Application Support/desk/claude-state/<session id>.<state>
where <state> is
    working   a prompt was submitted, or a question was just answered
    asking    blocked on you: a permission prompt, a question, a plan to approve
    done      the turn ended
The file's content is JSON: {"what": ..., "agent": ..., "at": ...}.
indicators/claude-sessions.5s.py reads it.

It must stay inert: nothing on stdout (a UserPromptSubmit hook's stdout is
added to the model's context), nothing on stderr, always exit 0.
"""
import glob
import json
import os
import sys
import time

DIR = os.path.expanduser("~/Library/Application Support/desk/claude-state")
ASKING_MODES = {"default", "acceptEdits", "plan"}   # permission modes that ask the user
ASK_TOOLS = {"AskUserQuestion": "a question", "ExitPlanMode": "a plan to approve"}
ASK_NOTICES = {"permission_prompt": "permission", "elicitation_dialog": "a question", "agent_needs_input": "input"}


def current(session):
    """(state, detail) of the session's file, or (None, {})."""
    for path in glob.glob(f"{DIR}/{session}.*"):
        try:
            with open(path) as f:
                return path.rsplit(".", 1)[1], json.load(f)
        except (OSError, ValueError):
            return path.rsplit(".", 1)[1], {}
    return None, {}


def write(session, state, **detail):
    os.makedirs(DIR, exist_ok=True)
    for path in glob.glob(f"{DIR}/{session}.*"):
        os.remove(path)
    if state:
        with open(f"{DIR}/{session}.{state}", "w") as f:
            json.dump({**detail, "at": time.time()}, f)


def main():
    e = json.load(sys.stdin)
    session, event = e.get("session_id"), e.get("hook_event_name")
    if not session or "/" in session:
        return
    agent = e.get("agent_id")   # set when the hook fires inside a subagent
    tool = e.get("tool_name", "")
    state, detail = current(session)

    if event == "UserPromptSubmit":
        write(session, "working")
    elif event == "PermissionRequest":
        # In auto mode this fires for every call the classifier looks at, with
        # nobody asked. Only the modes that put the prompt on screen count; a
        # prompt that does appear in another mode is caught by the Notification.
        if e.get("permission_mode") in ASKING_MODES:
            write(session, "asking", what=f"permission: {tool}" if tool else "permission", agent=agent)
    elif event == "PreToolUse" and tool in ASK_TOOLS:
        write(session, "asking", what=ASK_TOOLS[tool], agent=agent)
    elif event == "Notification" and e.get("notification_type") in ASK_NOTICES:
        if state != "asking":   # the events above come first and say more
            write(session, "asking", what=ASK_NOTICES[e["notification_type"]], agent=agent)
    elif event in ("PostToolUse", "PostToolUseFailure"):
        # The answer came. Only the agent that was asking clears it: another
        # one finishing a tool says nothing about the prompt still on screen.
        if state == "asking" and detail.get("agent") == agent:
            write(session, "working")
    elif event == "Stop" and not agent:
        write(session, "done")
    elif event == "SessionEnd" and not agent:
        write(session, None)


try:
    main()
except Exception:   # never a visible error in someone's session
    pass
