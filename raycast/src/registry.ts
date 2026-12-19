// The project registry: ~/Library/Application Support/karabiner-config/projects.json,
// a hand-editable list of {name, path, hide?}. `scan` only ever adds folders it
// has not seen; it never renames, reorders or removes an entry, so the list is
// what you made it. A project's tmux session is the one its .envrc creates
// (SESSION="…"), else one named after the project.
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

import { ENV, go, sessionKeys, tmuxSessions } from "./tmux";

const run = promisify(execFile);
const HOME = os.homedir();
const REGISTRY = path.join(HOME, "Library/Application Support/karabiner-config/projects.json");
// Where projects live (tmux/sessions.py ROOTS).
const ROOTS = [path.join(HOME, "Documents/Programming"), path.join(HOME, "github")];

type Entry = { name: string; path: string; hide?: boolean };

export type Project = Entry & {
  session: string; // the tmux session opening it goes to
  envrc: boolean; // its .envrc builds that session
  live: boolean; // the session is running
  key?: string; // the session's Hyper+J key
};

const expand = (p: string) => (p.startsWith("~") ? path.join(HOME, p.slice(1)) : p);
const tilde = (p: string) => (p.startsWith(HOME) ? "~" + p.slice(HOME.length) : p);

function read(): Entry[] {
  try {
    return JSON.parse(fs.readFileSync(REGISTRY, "utf8"));
  } catch {
    return [];
  }
}

function write(entries: Entry[]) {
  fs.mkdirSync(path.dirname(REGISTRY), { recursive: true });
  const tmp = `${REGISTRY}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(entries, null, 2) + "\n");
  fs.renameSync(tmp, REGISTRY);
}

/** Add every folder under ROOTS the registry does not have yet. Returns how many. */
export function scan(): number {
  const entries = read();
  const known = new Set(entries.map((e) => expand(e.path)));
  let added = 0;
  for (const root of ROOTS) {
    if (!fs.existsSync(root)) continue;
    for (const d of fs.readdirSync(root, { withFileTypes: true })) {
      const dir = path.join(root, d.name);
      if (!d.isDirectory() || d.name.startsWith(".") || known.has(dir)) continue;
      entries.push({ name: d.name, path: tilde(dir) });
      added++;
    }
  }
  if (added || !fs.existsSync(REGISTRY)) write(entries);
  return added;
}

/** Keep a project in the registry (so a scan does not bring it back) but off the list. */
export function hide(projectPath: string) {
  write(read().map((e) => (e.path === projectPath ? { ...e, hide: true } : e)));
}

function envrcSession(dir: string): string | undefined {
  try {
    return /^SESSION="?([^"\n]+)"?/m.exec(fs.readFileSync(path.join(dir, ".envrc"), "utf8"))?.[1];
  } catch {
    return undefined;
  }
}

/** The registry's visible projects, always in name order. */
export async function projects(): Promise<Project[]> {
  scan(); // every time: a new folder is in the list without anyone asking
  const live = new Set((await tmuxSessions()).map((s) => s.name));
  const keys = sessionKeys();
  const entries = read().filter((e) => !e.hide && fs.existsSync(expand(e.path)));
  const fromEnvrc = new Map(entries.map((e) => [e.path, envrcSession(expand(e.path))]));
  const claimed = new Set(fromEnvrc.values());
  return entries
    .map((e) => {
      // No .envrc: a session named after the project (tmux has no "." or ":"
      // in names), kept clear of a name some other project's .envrc uses.
      const plain = e.name.replace(/[.:\s]+/g, "-");
      const session = fromEnvrc.get(e.path) ?? (claimed.has(plain) ? `${plain}-2` : plain);
      return { ...e, session, envrc: fromEnvrc.get(e.path) !== undefined, live: live.has(session), key: keys[session] };
    })
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

// Runs a project's .envrc with tmux's attach and switch-client turned into
// no-ops: the session it describes gets built, detached, and `go` then puts it
// on screen the same way as any other. (They are plain bash: no direnv stdlib.)
const BUILD = `tmux() { case "$1" in attach|attach-session|switch-client) ;; *) command tmux "$@" ;; esac; }; . ./.envrc`;

/** Go to a project's session, creating it first if it is not running. */
export async function open(p: Project, newWindow = false): Promise<void> {
  const dir = expand(p.path);
  if (!p.live) {
    const env = { ...ENV, TMUX: undefined, PWD: dir };
    if (p.envrc) await run("/bin/bash", ["-c", BUILD], { cwd: dir, env, timeout: 20_000 }).catch(() => undefined);
    const built = (await tmuxSessions()).some((s) => s.name === p.session);
    if (!built) await run("tmux", ["new-session", "-d", "-s", p.session, "-c", dir], { env });
  }
  await go(p.session, newWindow);
}
