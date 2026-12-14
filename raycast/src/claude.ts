// Running Claude Code sessions, read from what Claude Code itself keeps on disk:
//   ~/.claude/sessions/<pid>.json           one per live process: name, cwd, tmux
//                                           pane, status ("busy" / "idle") and
//                                           when the status last changed
//   ~/.claude/projects/*/<sessionId>.jsonl  the transcript; its tail holds the
//                                           last thing the session said
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const run = promisify(execFile);
const HOME = os.homedir();
const SESSIONS = path.join(HOME, ".claude/sessions");
const PROJECTS = path.join(HOME, ".claude/projects");
const ENV = { ...process.env, PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" };
const TAIL = 256 * 1024; // bytes of transcript read to find the last message

export type Session = {
  pid: number;
  id: string;
  name: string;
  cwd: string;
  tmux?: string; // "<session>:@<window>.%<pane>"
  busy: boolean;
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
        since: s.statusUpdatedAt ?? s.updatedAt ?? s.startedAt,
        said: file && lastSaid(file),
      });
    } catch {
      // half-written or unreadable: skip it this round
    }
  }
  // Working first, then whatever changed most recently.
  return out.sort((a, b) => Number(b.busy) - Number(a.busy) || b.since - a.since);
}

/** "40s", "12m", "3h", "5d". */
export function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}

const osa = (script: string) => run("osascript", ["-e", script]).then((r) => r.stdout.trim());

const ITERM_TTY = `
  if application "iTerm2" is running then
    tell application "iTerm2" to return tty of current session of current window
  end if
  return ""`;

const raise = (tty: string) => `
  tell application "iTerm2"
    repeat with w in windows
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is "${tty}" then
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
  return ""`;

// The tmux client to switch: the one in iTerm2's current window when that is a
// client, else whichever was used last. Undefined when nothing is attached.
async function client(): Promise<string | undefined> {
  const out = (await run("tmux", ["list-clients", "-F", "#{client_tty}\t#{client_activity}"], { env: ENV })).stdout;
  const clients = out
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"))
    .map(([tty, activity]) => ({ tty, activity: Number(activity) }));
  if (!clients.length) return undefined;
  const front = await osa(ITERM_TTY).catch(() => "");
  if (clients.some((c) => c.tty === front)) return front;
  return clients.sort((a, b) => b.activity - a.activity)[0].tty;
}

/**
 * Bring a session's pane to the front: select its window and pane, then switch
 * the tmux client already on screen to that session (switch-client: one iTerm2
 * window, nothing is detached or re-attached) and raise it. With no client, or
 * with `newWindow`, open an iTerm2 window attached to it instead. Same approach
 * as tmux/sessions.py `go`.
 */
export async function focus(tmux: string, newWindow = false): Promise<void> {
  const [session, target] = tmux.split(/:(?=@)/);
  const [window, pane] = target.split(".");
  await run("tmux", ["select-window", "-t", `=${session}:${window}`], { env: ENV });
  await run("tmux", ["select-pane", "-t", pane], { env: ENV });
  const tty = newWindow ? undefined : await client().catch(() => undefined);
  if (tty) {
    await run("tmux", ["switch-client", "-c", tty, "-t", `=${session}`], { env: ENV });
    if ((await osa(raise(tty))) === "ok") return;
  }
  await osa(`
    tell application "iTerm2"
      set w to (create window with default profile)
      tell current session of w to write text "tmux attach -t '${session}'"
      activate
    end tell`);
}
