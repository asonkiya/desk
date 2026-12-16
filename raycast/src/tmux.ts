// tmux sessions, and going to one. Same rules as tmux/sessions.py (Hyper+J),
// reimplemented here so the extension stands alone.
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const run = promisify(execFile);
// A UTF-8 locale is not optional: without one (Raycast gives extensions none)
// tmux prints the tabs in a -F format as "_", and nothing below can be split.
export const ENV = { ...process.env, PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin", LC_ALL: "en_US.UTF-8" };
// The permanent Hyper+J key of each session name; sessions.py owns the file.
const KEYFILE = path.join(os.homedir(), "Library/Application Support/karabiner-config/session-keys.json");

export type TmuxSession = {
  name: string;
  windows: number;
  attached: boolean;
  path: string;
  key?: string; // its Hyper+J key, once sessions.py has given it one
};

/** Session name -> its Hyper+J key, for every name sessions.py has seen. */
export function sessionKeys(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(KEYFILE, "utf8"));
  } catch {
    return {}; // not written yet
  }
}

/** Every tmux session, by name: the order never depends on what was used last. */
export async function tmuxSessions(): Promise<TmuxSession[]> {
  const format = "#{session_name}\t#{session_windows}\t#{session_attached}\t#{session_path}";
  const out = await run("tmux", ["ls", "-F", format], { env: ENV }).then(
    (r) => r.stdout,
    () => "", // no server: no sessions
  );
  const keys = sessionKeys();
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"))
    .map(([name, windows, attached, dir]) => ({
      name,
      windows: Number(windows),
      attached: Number(attached) > 0,
      path: dir,
      key: keys[name],
    }))
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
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
 * Go to a tmux session: switch the client already on screen to it
 * (switch-client: one iTerm2 window, nothing is detached or re-attached) and
 * raise that window. With no client, or with `newWindow`, open an iTerm2
 * window attached to it instead.
 */
export async function go(session: string, newWindow = false): Promise<void> {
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
