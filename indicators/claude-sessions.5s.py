#!/usr/bin/env python3
"""SwiftBar plugin: running Claude Code sessions in the menubar.

Title, in words: "desk needs you · 2 running · vibeOS done". First whatever is
blocked on you (a question, a permission prompt, a plan to approve), then how
many are working, then what finished in the last RECENT minutes; a project
name when it is one, a count when it is more. Nothing but a grey mark when
there is none of the three.

"Needs you" comes from two places, either is enough: the session file's own
status ("waiting", with what for), and the state file claude/state-hook.py
keeps (~/Library/Application Support/desk/claude-state/<id>.asking), which
also says which tool is waiting for permission. The dropdown lists every live session with
the last thing it said; a click goes to its tmux pane (tmux/sessions.py pane).

Read from what Claude Code keeps on disk, the same as raycast/src/claude.ts:
~/.claude/sessions/<pid>.json and the tail of the session's transcript.
Symlinked into the SwiftBar plugin folder by setup.sh.
"""
import glob
import json
import os
import subprocess
import time

HOME = os.path.expanduser("~")
SESSIONS = HOME + "/.claude/sessions"
PROJECTS = HOME + "/.claude/projects"
STATE = HOME + "/Library/Application Support/desk/claude-state"
SESSIONS_PY = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(__file__))), "tmux/sessions.py")
RECENT = 10 * 60       # seconds a stopped session stays in the title
TAIL = 128 * 1024      # bytes of transcript read to find the last message
WIDTH = 70             # characters of that message shown
STALE = 2              # seconds: an asking file older than the session going idle by this much is over
os.environ["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"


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


def out(*cmd):
    return subprocess.run(cmd, capture_output=True, text=True).stdout


_panes = None


def pane_of(pid):
    """The tmux pane a process runs in, found by walking up to a pane's shell.

    For a session Claude Code recorded no pane for (one started by another
    session, in the background)."""
    global _panes
    if _panes is None:
        shells = dict(line.split() for line in out("tmux", "list-panes", "-a", "-F", "#{pane_pid} #{pane_id}").splitlines())
        parents = dict(line.split() for line in out("ps", "-axo", "pid=,ppid=").splitlines())
        _panes = (shells, parents)
    shells, parents = _panes
    pid = str(pid)
    for _ in range(30):
        if pid in shells:
            return shells[pid]
        pid = parents.get(pid)
        if not pid or pid == "1":
            break
    return None


def asking(s):
    """What the session is blocked on, or None when it is not."""
    if s.get("status") == "waiting":
        return s.get("waitingFor") or "input needed"
    for path in glob.glob(f"{STATE}/{s['sessionId']}.asking"):
        try:
            with open(path) as f:
                detail = json.load(f)
        except (OSError, ValueError):
            return "input needed"
        # Esc at a prompt fires no hook, so the file outlives the prompt. The
        # session going idle after the file was written says it is over.
        if s.get("status") == "idle" and s.get("statusUpdatedAt", 0) / 1000 > detail.get("at", 0) + STALE:
            return None
        return detail.get("what") or "input needed"
    return None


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
                "asking": asking(s),
                "idle": max(0, time.time() - since),
                "tmux": s.get("tmux") or pane_of(s["pid"]),
                "said": last_said(s["sessionId"]),
            })
        except (ValueError, KeyError, OSError):   # half-written: skip it this round
            continue
    # Blocked on you first, then working, then whatever stopped most recently.
    return sorted(out, key=lambda s: (not s["asking"], not s["busy"], s["idle"]))


def clean(text):
    return text.replace("|", "¦")   # SwiftBar reads | as the start of a row's parameters


all_sessions = sessions()
waiting = [s for s in all_sessions if s["asking"]]
working = sum(s["busy"] and not s["asking"] for s in all_sessions)
stopped = [s for s in all_sessions if not s["busy"] and not s["asking"] and s["idle"] < RECENT]

parts = []
if len(waiting) == 1:
    parts.append(f"{clean(waiting[0]['project'])} needs you")
elif waiting:
    parts.append(f"{len(waiting)} need you")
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
    if s["asking"]:
        mark, state = "?", f"needs you ({clean(s['asking'])})"
    elif s["busy"]:
        mark, state = "▸", "working"
    else:
        mark, state = ("✓" if s["idle"] < RECENT else "·"), "done"
    row = f"{mark} {clean(s['project'])}   {state} {ago(s['idle'])}"
    action = f' bash="{SESSIONS_PY}" param1=pane param2="{s["tmux"]}" terminal=false' if s["tmux"] else ""
    # No colour on a row that can be clicked: SwiftBar greys the ones that cannot.
    print(f"{row} |{action}")
    if s["said"]:
        said = clean(s["said"])
        said = said if len(said) <= WIDTH else said[:WIDTH - 1] + "…"
        print(f"{said} | size=11 color=#888888{action}")
