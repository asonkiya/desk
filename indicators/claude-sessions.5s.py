#!/usr/bin/env python3
"""SwiftBar plugin: running Claude Code sessions in the menubar.

Title, in words: "2 running · desk done". How many are working, then what
stopped in the last RECENT minutes, by project name when it is one and as a
count when it is more (finished, or waiting on a question; the session files
do not say which). Nothing but a grey mark when neither. The dropdown lists every live session with
the last thing it said; a click goes to its tmux pane (tmux/sessions.py pane).

Read from what Claude Code keeps on disk, the same as raycast/src/claude.ts:
~/.claude/sessions/<pid>.json and the tail of the session's transcript.
Symlinked into the SwiftBar plugin folder by setup.sh.
"""
import glob
import json
import os
import time

HOME = os.path.expanduser("~")
SESSIONS = HOME + "/.claude/sessions"
PROJECTS = HOME + "/.claude/projects"
SESSIONS_PY = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(__file__))), "tmux/sessions.py")
RECENT = 10 * 60       # seconds a stopped session stays in the title
TAIL = 128 * 1024      # bytes of transcript read to find the last message
WIDTH = 70             # characters of that message shown


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def last_said(session_id):
    """The first line of the last thing the session told the user."""
    files = glob.glob(f"{PROJECTS}/*/{session_id}.jsonl")
    if not files:
        return ""
    with open(files[0], "rb") as f:
        f.seek(0, os.SEEK_END)
        f.seek(max(0, f.tell() - TAIL))
        lines = f.read().decode("utf-8", "ignore").split("\n")
    for line in reversed(lines):
        if '"assistant"' not in line:
            continue
        try:
            entry = json.loads(line)
        except ValueError:   # the first line of the tail is usually cut mid-entry
            continue
        if entry.get("type") != "assistant" or entry.get("isSidechain"):
            continue
        for part in entry.get("message", {}).get("content", []):
            if part.get("type") != "text":
                continue
            for text in part["text"].split("\n"):
                text = text.translate({ord(c): None for c in "*`#>"}).strip()
                if text:
                    return text
    return ""


def ago(seconds):
    for unit, size in (("d", 86400), ("h", 3600), ("m", 60)):
        if seconds >= size:
            return f"{int(seconds // size)}{unit}"
    return f"{int(seconds)}s"


def sessions():
    out = []
    for path in glob.glob(SESSIONS + "/*.json"):
        try:
            with open(path) as f:
                s = json.load(f)
            if not alive(s["pid"]):   # a crashed session leaves its file behind
                continue
            since = (s.get("statusUpdatedAt") or s.get("updatedAt") or s["startedAt"]) / 1000
            out.append({
                "project": os.path.basename(s["cwd"]),
                "busy": s.get("status") == "busy",
                "idle": max(0, time.time() - since),
                "tmux": s.get("tmux"),
                "said": last_said(s["sessionId"]),
            })
        except (ValueError, KeyError, OSError):   # half-written: skip it this round
            continue
    # Working first, then whatever stopped most recently.
    return sorted(out, key=lambda s: (not s["busy"], s["idle"]))


def clean(text):
    return text.replace("|", "¦")   # SwiftBar reads | as the start of a row's parameters


all_sessions = sessions()
working = sum(s["busy"] for s in all_sessions)
stopped = [s for s in all_sessions if not s["busy"] and s["idle"] < RECENT]

parts = []
if working:
    parts.append(f"{working} running")
if len(stopped) == 1:
    parts.append(f"{clean(stopped[0]['project'])} done")
elif stopped:
    parts.append(f"{len(stopped)} done")
print(f"✳ {' · '.join(parts)} | " if parts else "✳ | color=#888888")
print("---")
if not all_sessions:
    print("No Claude Code sessions")
for s in all_sessions:
    mark = "▸" if s["busy"] else ("✓" if s["idle"] < RECENT else "·")
    state = "working" if s["busy"] else "stopped"
    row = f"{mark} {clean(s['project'])}   {state} {ago(s['idle'])}"
    action = f' bash="{SESSIONS_PY}" param1=pane param2="{s["tmux"]}" terminal=false' if s["tmux"] else ""
    dim = "" if s["busy"] or s["idle"] < RECENT else " color=#888888"
    print(f"{row} |{action}{dim}")
    if s["said"]:
        said = clean(s["said"])
        said = said if len(said) <= WIDTH else said[:WIDTH - 1] + "…"
        print(f"{said} | size=11 color=#888888{action}")
