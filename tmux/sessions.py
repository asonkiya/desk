#!/usr/bin/env python3
"""tmux sessions as a Hyper wheel: Hyper+F inside iTerm2.

    sessions.py list       the live sessions as wheel items (JSON), one key each
    sessions.py go K       switch the tmux client already on screen to session
                           K (switch-client: one iTerm2 window, nothing is
                           detached or re-attached), or open a window attached
                           to it when no client exists
    sessions.py last       switch that client back to the session it was on
                           before (switch-client -l): tapping Hyper+F
    sessions.py pane T     put tmux pane T ("<session>:@<window>.%<pane>", as
                           Claude Code records it, or a bare "%<pane>") on
                           screen: the click in the menubar indicator
                           (indicators/claude-sessions.5s.py) and the widget
    sessions.py show NAME  put session NAME on screen (the Raycast widgets' click)
    sessions.py projects   project directories with no session yet, as items
    sessions.py new K      build project K's session in the background (its
                           .envrc, with attach/switch-client stubbed out) and
                           switch to it the way `go` does

The HUD runs `list`/`projects` when the wheel is shown (a `provider` menu in
sublayers.json), and Karabiner binds every wheel key to `go`/`new` with that
key; both sides assign keys with assign() below, so what the wheel shows is
what the key does.

A session's key is permanent. The first time a name is seen it takes a letter
of its own name (else any free key) and that goes into KEYFILE; from then on
the name has that key whatever else is running, and no other name is given it,
live or not. So a key learned once can be pressed without looking. A project
is keyed by the session its .envrc creates: the key that starts it (F N k) is
the key that goes to it afterwards (F k). To move one, edit KEYFILE by hand.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

ROOTS = ["~/Documents/Programming", "~/github"]   # where projects (dirs with a .envrc) live
KEYS = "abcdeghijklmopqrstuvwxyz1234567890"   # no f (held: it is the wheel's key), no n (Hyper+F N is the "new" step)
KEYFILE = os.path.expanduser("~/Library/Application Support/desk/session-keys.json")   # {name: key}
os.environ["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
os.environ["LC_ALL"] = "en_US.UTF-8"   # without a UTF-8 locale tmux prints the tabs in a -F format as "_"


def sh(*cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else ""


def osa(script):
    return subprocess.run(["osascript", "-e", script], capture_output=True, text=True).stdout.strip()


def saved_keys():
    try:
        with open(KEYFILE) as f:
            return {n: k for n, k in json.load(f).items() if isinstance(k, str) and k in KEYS}
    except (OSError, ValueError, AttributeError):
        return {}


def save_keys(keys):
    os.makedirs(os.path.dirname(KEYFILE), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(KEYFILE))
    with os.fdopen(fd, "w") as f:
        json.dump(dict(sorted(keys.items())), f, indent=2)
        f.write("\n")
    os.replace(tmp, KEYFILE)   # atomic: list and go can run at once


def assign(names):
    """name -> key, from KEYFILE. A name seen before has its key, always. A new
    one takes the first letter of its own name that no name has ever been given,
    else the first such key of all, and is written down. Only when every key is
    spoken for does a new name take one from a name that is not in `names`."""
    saved = saved_keys()
    out, new = {}, []
    for n in sorted(names, key=str.lower):
        if n in saved and saved[n] not in out.values():
            out[n] = saved[n]
        else:
            new.append(n)   # never seen (or a hand-edit gave two names one key)
    for n in new:
        taken = set(saved.values()) | set(out.values())
        letters = [c for c in n.lower() if c in KEYS and c.isalpha()]
        k = next((c for c in letters if c not in taken), None) or next((c for c in KEYS if c not in taken), None)
        if k is None:
            k = next((c for c in KEYS if c not in out.values()), None)
            if k is None:
                break
            saved = {m: v for m, v in saved.items() if v != k}
        out[n] = saved[n] = k
    if new:
        save_keys(saved)
    return out


def item(key, label, symbol):
    return {"key": key.upper(), "code": key, "label": label, "icon": {"symbol": symbol}}


def placeholder(text):
    return [{"key": "", "code": "", "label": text, "icon": {"symbol": "moon.zzz"}}]


# ---- sessions ---------------------------------------------------------------

def sessions():
    rows = [l.split("\t") for l in sh("tmux", "ls", "-F", "#{session_name}\t#{session_attached}\t#{session_path}").splitlines()]
    return {name: {"attached": int(att) > 0, "path": path} for name, att, path in rows}


def clients():
    """tty -> last activity (epoch seconds) of every attached tmux client."""
    rows = [l.split("\t") for l in sh("tmux", "list-clients", "-F", "#{client_tty}\t#{client_activity}").splitlines()]
    return {tty: int(act) for tty, act in rows}


def client():
    """The client to switch: the one in iTerm2's current window when that is a
    tmux client, else whichever was used last. None when nothing is attached."""
    c = clients()
    if not c:
        return None
    front = osa('''
        if application "iTerm2" is running then
            tell application "iTerm2" to return tty of current session of current window
        end if
        return ""''')
    return front if front in c else max(c, key=c.get)


def cmd_list():
    s = sessions()
    keys = assign(s)
    items = [item(keys[n], n, "terminal.fill" if s[n]["attached"] else "terminal") for n in sorted(s, key=str.lower) if n in keys]
    print(json.dumps(items or placeholder("no tmux sessions")))


def focus_tty(tty):
    """Bring the iTerm2 window whose session sits on `tty` to the front."""
    return osa(f'''
        tell application "iTerm2"
            repeat with w in windows
                repeat with t in tabs of w
                    repeat with s in sessions of t
                        if tty of s is "{tty}" then
                            select w
                            select t
                            select s
                            activate
                            return "ok"
                        end if
                    end repeat
                end repeat
            end repeat
        end tell
        return ""''') == "ok"


def new_window(text):
    """A new iTerm2 window with `text` typed into its shell."""
    osa(f'''
        tell application "iTerm2"
            set w to (create window with default profile)
            tell current session of w to write text "{text}"
            activate
        end tell''')


def cmd_go(key):
    s = sessions()
    name = next((n for n, k in assign(s).items() if k == key), None)
    if name is not None:
        show(name)


def show(name):
    """Put session `name` on screen: switch the client that is there, else open a window on it."""
    tty = client()
    if tty:
        sh("tmux", "switch-client", "-c", tty, "-t", "=" + name)
        if focus_tty(tty):
            return
    new_window(f"tmux attach -t '{name}'")


def cmd_pane(target):
    # Pane ids are unique across the server, so the pane says which session
    # it is in now; the name in the target is the one it had when recorded.
    pane = target.rpartition(".")[2]
    session = sh("tmux", "display-message", "-p", "-t", pane, "#{session_name}").strip()
    if not session:
        return
    sh("tmux", "select-window", "-t", pane)
    sh("tmux", "select-pane", "-t", pane)
    show(session)


def cmd_last():
    tty = client()
    if tty:
        sh("tmux", "switch-client", "-c", tty, "-l")
        focus_tty(tty)


# ---- projects ---------------------------------------------------------------

def project_session(path):
    """The session a project's .envrc creates (SESSION="…"), else its directory name."""
    try:
        with open(os.path.join(path, ".envrc")) as f:
            m = re.search(r'^SESSION="?([^"\n]+)"?', f.read(), re.M)
            if m:
                return m.group(1)
    except OSError:
        pass
    return os.path.basename(path)


def projects():
    out = {}
    for root in ROOTS:
        root = os.path.expanduser(root)
        for d in sorted(os.listdir(root)) if os.path.isdir(root) else []:
            p = os.path.join(root, d)
            if d.startswith(".") or not os.path.isdir(p):
                continue
            if os.path.exists(os.path.join(p, ".envrc")):   # the ones set up as tmux environments
                out[d] = p
    live = sessions()
    return {d: p for d, p in out.items() if project_session(p) not in live}


def project_keys(p):
    """project dir name -> key: the key of the session it creates."""
    sess = {d: project_session(path) for d, path in p.items()}
    keys = assign(set(sess.values()))
    out = {}
    for d in sorted(p, key=str.lower):
        k = keys.get(sess[d])
        if k and k not in out.values():   # two dirs claiming one session: the first has it
            out[d] = k
    return out


def cmd_projects():
    p = projects()
    keys = project_keys(p)
    items = [item(keys[d], d, "folder") for d in sorted(p, key=str.lower) if d in keys]
    print(json.dumps(items or placeholder("every project has a session")))


# A project's .envrc with tmux's attach and switch-client turned into no-ops:
# the session it describes gets built, detached (raycast/src/registry.ts BUILD).
BUILD = 'tmux() { case "$1" in attach|attach-session|switch-client) ;; *) command tmux "$@" ;; esac; }; . ./.envrc'


def cmd_new(key):
    p = projects()
    name = next((d for d, k in project_keys(p).items() if k == key), None)
    if name is None:
        return
    path, session = p[name], project_session(p[name])
    env = {k: v for k, v in os.environ.items() if k != "TMUX"}
    env["PWD"] = path
    try:
        subprocess.run(["/bin/bash", "-c", BUILD], cwd=path, env=env, capture_output=True, timeout=20)
    except subprocess.TimeoutExpired:
        pass
    if session not in sessions():   # the .envrc built nothing: a bare session there
        sh("tmux", "new-session", "-d", "-s", session, "-c", path)
    show(session)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a == ["list"]:
        cmd_list()
    elif a == ["last"]:
        cmd_last()
    elif a == ["projects"]:
        cmd_projects()
    elif len(a) == 2 and a[0] == "show":
        show(a[1])
    elif len(a) == 2 and a[0] == "pane":
        cmd_pane(a[1])
    elif len(a) == 2 and a[0] == "go":
        cmd_go(a[1])
    elif len(a) == 2 and a[0] == "new":
        cmd_new(a[1])
    else:
        print(__doc__)
