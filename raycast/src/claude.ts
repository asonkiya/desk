// Running Claude Code sessions, read from what Claude Code itself keeps on disk:
//   ~/.claude/sessions/<pid>.json           one per live process: name, cwd, tmux
//                                           pane, status ("busy" / "idle" /
//                                           "waiting" with `waitingFor`) and
//                                           when the status last changed
//   ~/.claude/projects/*/<sessionId>.jsonl  the transcript; its tail holds the
//                                           last thing the session said
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

import { ENV, go } from "./tmux";

const run = promisify(execFile);
const HOME = os.homedir();
const SESSIONS = path.join(HOME, ".claude/sessions");
const PROJECTS = path.join(HOME, ".claude/projects");
// One file per session, named <id>.<state>, kept by desk's claude/state-hook.py.
const STATE = path.join(HOME, "Library/Application Support/desk/claude-state");
const STALE = 2; // seconds: an asking file older than the session going idle by this much is over
const TAIL = 256 * 1024; // bytes of transcript read to find the last message

export type Session = {
  pid: number;
  id: string;
  name: string;
  cwd: string;
  tmux?: string; // "<session>:@<window>.%<pane>"
  busy: boolean;
  asking?: string; // what it is blocked on you for, when it is
  since: number; // ms epoch of the last status change
  said?: string; // the last thing it told the user, one line
};

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Blocked on the user: Claude Code says so itself ("waiting"), or the hook
// recorded a permission prompt, a question or a plan to approve.
function asking(s: {
  sessionId: string;
  status?: string;
  waitingFor?: string;
  statusUpdatedAt?: number;
}): string | undefined {
  if (s.status === "waiting") return s.waitingFor ?? "input needed";
  try {
    const detail = JSON.parse(fs.readFileSync(path.join(STATE, `${s.sessionId}.asking`), "utf8"));
    // Esc at a prompt fires no hook, so the file outlives the prompt. The
    // session going idle after the file was written says it is over.
    if (s.status === "idle" && (s.statusUpdatedAt ?? 0) / 1000 > (detail.at ?? 0) + STALE) return undefined;
    return detail.what ?? "input needed";
  } catch {
    return undefined; // no such file: not asking
  }
}

function transcript(id: string): string | undefined {
  for (const dir of fs.readdirSync(PROJECTS)) {
    const file = path.join(PROJECTS, dir, `${id}.jsonl`);
    if (fs.existsSync(file)) return file;
  }
}

// The last assistant text in the transcript's tail, flattened to one line.
function lastSaid(file: string): string | undefined {
  const { size } = fs.statSync(file);
  const length = Math.min(size, TAIL);
  const buffer = Buffer.alloc(length);
  const fd = fs.openSync(file, "r");
  fs.readSync(fd, buffer, 0, length, size - length);
  fs.closeSync(fd);
  const lines = buffer.toString("utf8").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"assistant"')) continue;
    try {
      const entry = JSON.parse(lines[i]);
      if (entry.type !== "assistant" || entry.isSidechain) continue;
      const text = (entry.message?.content ?? []).find((c: { type: string }) => c.type === "text")?.text as
        | string
        | undefined;
      const line = text
        ?.split("\n")
        .map((l) => l.replace(/[*`#>]/g, "").trim())
        .find(Boolean);
      if (line) return line;
    } catch {
      // the first line of the tail is usually cut mid-entry
    }
  }
}

export function sessions(): Session[] {
  if (!fs.existsSync(SESSIONS)) return [];
  const out: Session[] = [];
  for (const f of fs.readdirSync(SESSIONS)) {
    if (!f.endsWith(".json")) continue;
    try {
      const s = JSON.parse(fs.readFileSync(path.join(SESSIONS, f), "utf8"));
      if (!alive(s.pid)) continue; // a crashed session leaves its file behind
      const file = transcript(s.sessionId);
      out.push({
        pid: s.pid,
        id: s.sessionId,
        name: s.name ?? path.basename(s.cwd),
        cwd: s.cwd,
        tmux: s.tmux,
        busy: s.status === "busy",
        asking: asking(s),
        since: s.statusUpdatedAt ?? s.updatedAt ?? s.startedAt,
        said: file && lastSaid(file),
      });
    } catch {
      // half-written or unreadable: skip it this round
    }
  }
  // Blocked on you first, then working, then whatever changed most recently.
  return out.sort(
    (a, b) => Number(!!b.asking) - Number(!!a.asking) || Number(b.busy) - Number(a.busy) || b.since - a.since,
  );
}

/** "40s", "12m", "3h", "5d". */
export function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}

/**
 * Bring a session's pane to the front: select its window and pane, then go to
 * its tmux session (tmux.ts `go`: the client on screen is switched, nothing is
 * detached or re-attached; `newWindow` attaches a second iTerm2 window).
 */
export async function focus(tmux: string, newWindow = false): Promise<void> {
  // Pane ids are unique across the server, so the pane says which session it
  // is in now; the name in `tmux` is the one it had when the session started.
  const pane = tmux.slice(tmux.lastIndexOf(".") + 1);
  const session = (await run("tmux", ["display-message", "-p", "-t", pane, "#{session_name}"], { env: ENV })).stdout.trim();
  if (!session) return;
  await run("tmux", ["select-window", "-t", pane], { env: ENV });
  await run("tmux", ["select-pane", "-t", pane], { env: ENV });
  await go(session, newWindow);
}
