// `yarn activity [days]` — where the time went, and how focus held up.
//
// Reads the log hammerspoon/activity.lua keeps
// (~/Library/Application Support/desk/activity.tsv: one line per
// change of frontmost app or window title, plus idle / stop / start markers)
// and prints, for today or the last N days: active time per app, time on the
// distractions named in a local file (below), and focus: stretches of unbroken time in the work
// apps and every break out of them, with where it went and how long it took
// to come back.
import fs from "fs";
import os from "os";
import path from "path";

/** Being in one of these is working. */
const WORK: Record<string, string> = {
        "com.googlecode.iterm2": "iTerm",
        "com.anthropic.claudefordesktop": "Claude",
        "com.adibhanna.zennotes": "ZenNotes",
};

/**
 * Time to own up to: an app (bundle id regex) or a page (window title regex),
 * first match wins. The list is personal, so it is not in the repo: it is read
 * from ~/Library/Application Support/desk/distractions.json,
 *   [{ "name": "YouTube", "title": "- YouTube$" },
 *    { "name": "Discord", "bundle": "Discord" },
 *    { "name": "YouTube Music", "title": "YouTube Music$", "harmless": true }]
 * (`harmless`: only a label, not wasted time; list it ahead of what it would
 * otherwise be counted as). No file, no distractions section.
 */
type Distraction = { name: string; bundle?: RegExp; title?: RegExp; harmless?: boolean };
const DISTRACTIONS_FILE = process.env.DISTRACTIONS ?? path.join(os.homedir(), "Library/Application Support/desk/distractions.json");
const DISTRACTIONS: Distraction[] = fs.existsSync(DISTRACTIONS_FILE)
        ? (JSON.parse(fs.readFileSync(DISTRACTIONS_FILE, "utf8")) as { name: string; bundle?: string; title?: string; harmless?: boolean }[]).map((d) => ({
                name: d.name,
                bundle: d.bundle ? new RegExp(d.bundle) : undefined,
                title: d.title ? new RegExp(d.title) : undefined,
                harmless: d.harmless,
        }))
        : [];
const HARMLESS = new Set(DISTRACTIONS.filter((d) => d.harmless).map((d) => d.name));

const MIN_BREAK = 15; // seconds out of the work apps before it counts as a break
const LONG_BREAK = 600; // a "quick check" that ran past this gets listed

type Span = { start: number; end: number; bundle: string; app: string; title: string };

const LOG = process.env.ACTIVITY_LOG ?? path.join(os.homedir(), "Library/Application Support/desk/activity.tsv");
const days = Math.max(1, Number(process.argv[2]) || 1);
const midnight = new Date();
midnight.setHours(0, 0, 0, 0);
const since = midnight.getTime() / 1000 - (days - 1) * 86_400;

// Lines to spans. A focus line runs until the next line of any kind; after a
// `start` (Hammerspoon came back without a `stop`) the open span's real end is
// unknown, so it is dropped rather than stretched over the outage.
const spans: Span[] = [];
let open: Span | undefined;
for (const line of fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").split("\n") : []) {
        const [time, event, bundle, app, , title = ""] = line.split("\t");
        const at = Date.parse(time?.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")) / 1000;
        if (!event || Number.isNaN(at)) continue;
        if (open && event !== "start" && at > open.start) spans.push({ ...open, end: at });
        open = event === "focus" && bundle !== "com.apple.loginwindow" ? { start: at, end: at, bundle, app, title } : undefined;
}
if (open) spans.push({ ...open, end: Date.now() / 1000 }); // still in front now
const recent = spans.filter((s) => s.start >= since);

const isWork = (s: Span) => s.bundle in WORK;
const distraction = (s: Span) =>
        isWork(s) ? undefined : DISTRACTIONS.find((d) => (d.bundle?.test(s.bundle) ?? false) || (d.title?.test(s.title) ?? false))?.name;
const label = (s: Span) => WORK[s.bundle] ?? (distraction(s) ? `${s.app} · ${distraction(s)}` : s.app);

const dur = (sec: number) => {
        const m = Math.round(sec / 60);
        return sec < 60 ? `${Math.round(sec)}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
const add = (map: Map<string, number>, key: string, n: number) => map.set(key, (map.get(key) ?? 0) + n);
const top = (map: Map<string, number>, n = 10) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);
const clock = (at: number) => new Date(at * 1000).toTimeString().slice(0, 5);

if (!recent.length) {
        console.log(`Nothing logged ${days > 1 ? `in the last ${days} days` : "today"} (${LOG}).`);
        process.exit(0);
}

// Totals.
const apps = new Map<string, number>();
const wasted = new Map<string, number>();
let active = 0;
let work = 0;
for (const s of recent) {
        const t = s.end - s.start;
        active += t;
        add(apps, WORK[s.bundle] ?? s.app, t);
        if (isWork(s)) work += t;
        const d = distraction(s);
        if (d && !HARMLESS.has(d)) add(wasted, d, t);
}
const wastedTotal = [...wasted.values()].reduce((a, b) => a + b, 0);

// Focus. A stretch is unbroken time in the work apps (looking away for under
// MIN_BREAK does not break it); a break is everything between two stretches,
// or between a stretch and going idle, named after where most of it went.
type Break = { start: number; length: number; to: string; returned: boolean };
const stretches: number[] = [];
const breaks: Break[] = [];
let stretch: { start: number; end: number } | undefined;
let away: { start: number; end: number; to: Map<string, number> } | undefined;
const endBreak = (returned: boolean) => {
        if (!away) return;
        breaks.push({ start: away.start, length: away.end - away.start, to: top(away.to, 1)[0][0], returned });
        away = undefined;
};
const endStretch = () => {
        if (stretch) stretches.push(stretch.end - stretch.start);
        stretch = undefined;
};
let previousEnd = 0;
for (const s of recent) {
        if (s.start - previousEnd > 1) { // idle, asleep, or Hammerspoon down in between
                endStretch();
                endBreak(false);
        }
        previousEnd = s.end;
        if (isWork(s)) {
                if (away && away.end - away.start >= MIN_BREAK) {
                        endStretch();
                        endBreak(true);
                }
                away = undefined;
                stretch = { start: stretch?.start ?? s.start, end: s.end };
        } else if (stretch) {
                away ??= { start: s.start, end: s.end, to: new Map() };
                away.end = s.end;
                add(away.to, label(s), s.end - s.start);
        }
}
endStretch();
if (away && away.end - away.start >= MIN_BREAK) endBreak(false);

const range = days > 1 ? `last ${days} days` : "today";
console.log(`Activity, ${range}`);
console.log(`Active ${dur(active)}   Work ${dur(work)} (${Math.round((100 * work) / active)}%)   Distractions ${dur(wastedTotal)}\n`);

console.log("Apps");
for (const [name, t] of top(apps)) console.log(`${dur(t).padStart(8)}  ${name}`);

if (wasted.size) {
        console.log("\nDistractions");
        for (const [name, t] of top(wasted)) console.log(`${dur(t).padStart(8)}  ${name}`);
}

console.log(`\nFocus (${Object.values(WORK).join(", ")})`);
if (!stretches.length) console.log("  No time in the work apps.");
else {
        console.log(`  Stretches  ${stretches.length}, median ${dur(median(stretches))}, longest ${dur(Math.max(...stretches))}`);
        const perHour = work ? (breaks.length / (work / 3600)).toFixed(1) : "0";
        console.log(`  Breaks     ${breaks.length} (${perHour} per work hour), median ${dur(median(breaks.map((b) => b.length)))}`);
        const pulls = new Map<string, { n: number; t: number }>();
        for (const b of breaks) {
                const p = pulls.get(b.to) ?? { n: 0, t: 0 };
                pulls.set(b.to, { n: p.n + 1, t: p.t + b.length });
        }
        if (pulls.size) console.log("  Pulled away by");
        for (const [to, { n, t }] of [...pulls].sort((a, b) => b[1].n - a[1].n).slice(0, 8))
                console.log(`${`${n}×`.padStart(7)} ${dur(t).padStart(7)}  ${to}`);
        const long = breaks.filter((b) => b.length >= LONG_BREAK);
        if (long.length) console.log(`  Breaks over ${dur(LONG_BREAK)}`);
        for (const b of long) console.log(`${clock(b.start).padStart(9)} ${dur(b.length).padStart(7)}  ${b.to}${b.returned ? "" : " (did not come back)"}`);
}
