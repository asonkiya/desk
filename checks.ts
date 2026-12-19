// Build checks, run by rules.ts before karabiner.json is written. An error
// stops the build, so the last good karabiner.json stays live; a warning is
// only printed (in the `yarn watch` window).
//
//   error    a key bound twice in one object literal: JS keeps the last and
//            drops the first without a word, so a binding silently vanishes
//   error    a binding that can never fire because an earlier one takes the
//            same key under conditions that always hold when its own do
//   warning  `open -a` naming an app that is not installed (a warning, not an
//            error: setup.sh has to build on a Mac that lacks some of them)
//   warning  Karabiner did not load the karabiner.json just written (after
//            the write: `notLoaded`, at the bottom)
import fs from "fs";
import os from "os";
import path from "path";
import { transformSync } from "esbuild"; // already here: tsm runs on it
import { Manipulator, Profile, To } from "./types";

/** Duplicate keys in the object literals of every source file. */
function duplicateKeys(): string[] {
        const files = [
                ...fs.readdirSync(".").filter((f) => f.endsWith(".ts")),
                ...fs.readdirSync("profiles").filter((f) => f.endsWith(".ts")).map((f) => `profiles/${f}`),
        ];
        return files.flatMap((file) =>
                transformSync(fs.readFileSync(file, "utf8"), { loader: "ts", logLevel: "silent" }).warnings
                        .filter((w) => w.id === "duplicate-object-key")
                        .map((w) => `${file}:${w.location?.line}: ${w.text}`)
        );
}

const fromKey = (m: Manipulator) => m.from.key_code ?? m.from.pointing_button ?? JSON.stringify(m.from);

// Conditions as a set of strings, descriptions aside.
const conditionSet = (m: Manipulator) =>
        new Set((m.conditions ?? []).map((c) => JSON.stringify({ ...c, description: undefined })));

// Does `a`'s modifier pattern match every key press `b`'s does?
function coversModifiers(a: Manipulator, b: Manipulator): boolean {
        const ma = a.from.modifiers;
        if (JSON.stringify(ma) === JSON.stringify(b.from.modifiers)) return true;
        return !!ma && !ma.mandatory?.length && !!ma.optional?.includes("any");
}

/** Bindings shadowed by an earlier one: Karabiner takes the first match. */
function shadowed(manipulators: { rule: string; m: Manipulator }[]): string[] {
        const sets = manipulators.map(({ m }) => conditionSet(m));
        const out: string[] = [];
        manipulators.forEach(({ rule, m }, i) => {
                const first = manipulators.findIndex(({ m: a }, j) =>
                        j < i && fromKey(a) === fromKey(m) && coversModifiers(a, m) && [...sets[j]].every((c) => sets[i].has(c))
                );
                if (first < 0) return;
                const by = manipulators[first];
                out.push(`"${m.description ?? rule}" on ${fromKey(m)} (${rule}) can never fire: "${by.m.description ?? by.rule}" (${by.rule}) always takes the key first`);
        });
        return out;
}

const APP_DIRS = [
        "/Applications", "/Applications/Utilities", "/System/Applications", "/System/Applications/Utilities",
        "/System/Library/CoreServices", path.join(os.homedir(), "Applications"),
];

/** Apps `open -a` names (or `open /path/X.app`) that are not on this Mac. */
function missingApps(manipulators: { rule: string; m: Manipulator }[]): string[] {
        const missing = new Set<string>();
        for (const { m } of manipulators) {
                const events: To[] = [m.to, m.to_if_alone, m.to_after_key_up, m.to_if_held_down].flatMap((e) => e ?? []);
                for (const { shell_command: cmd } of events) {
                        if (!cmd) continue;
                        for (const [, quoted, bare, full] of cmd.matchAll(/\bopen (?:-g )?(?:-a (?:['"]([^'"]+)['"]|(\S+))|['"]?(\/[^'";&]+?\.app))/g)) {
                                const name = quoted ?? bare;
                                const found = full
                                        ? fs.existsSync(full)
                                        : APP_DIRS.some((d) => fs.existsSync(path.join(d, name.endsWith(".app") ? name : `${name}.app`)));
                                if (!found) missing.add(full ?? name);
                        }
                }
        }
        return [...missing].map((app) => `${app} is bound but not installed`);
}

export function check(profile: Profile): { errors: string[]; warnings: string[] } {
        const manipulators = (profile.complex_modifications?.rules ?? []).flatMap((r) =>
                r.manipulators.map((m) => ({ rule: r.description ?? "", m }))
        );
        return {
                errors: [...duplicateKeys(), ...shadowed(manipulators)],
                warnings: missingApps(manipulators),
        };
}

// ---- did Karabiner take it? -------------------------------------------------
// Karabiner resolves the ~/.config/karabiner link once and watches the file
// behind it. Move the repo or repoint the link and it goes on running the
// config it has, silently, while every build here succeeds. So after writing a
// changed karabiner.json, look for its "Load …karabiner.json" line.
const KARABINER_LOG = process.env.KARABINER_LOG ?? "/var/log/karabiner/core_service.log";
const LOAD_WAIT_MS = 5000;

function lastLoad(): number {
        const size = fs.statSync(KARABINER_LOG).size;
        const fd = fs.openSync(KARABINER_LOG, "r");
        const buf = Buffer.alloc(Math.min(size, 8192));
        fs.readSync(fd, buf, 0, buf.length, size - buf.length);
        fs.closeSync(fd);
        let last = 0;
        for (const m of buf.toString("utf8").matchAll(/^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3})\].*Load .*karabiner\.json/gm)) {
                last = Math.max(last, new Date(`${m[1]}T${m[2]}`).getTime()); // the log is in local time
        }
        return last;
}

/** Waits for Karabiner to load a karabiner.json written at `wrote`. Returns a
 *  warning when it does not, null when it did (or there is no Karabiner log to
 *  ask: a Mac it is not installed on yet). Only call it for a changed file:
 *  Karabiner does not reload an identical one. */
export function notLoaded(wrote: Date): string | null {
        if (!fs.existsSync(KARABINER_LOG)) return null;
        const pause = new Int32Array(new SharedArrayBuffer(4));
        for (let waited = 0; waited <= LOAD_WAIT_MS; waited += 100) {
                try {
                        if (lastLoad() >= wrote.getTime() - 50) return null;
                } catch {
                        return null; // unreadable log: nothing to conclude
                }
                Atomics.wait(pause, 0, 0, 100);
        }
        return (
                `Karabiner has not loaded this build (no Load line in ${KARABINER_LOG} within ${LOAD_WAIT_MS / 1000} s). ` +
                "It is probably still running an older config. Restart its agents: " +
                "launchctl kickstart -k gui/$UID/org.pqrs.service.agent.Karabiner-Core-Service-v3; " +
                "launchctl kickstart -k gui/$UID/org.pqrs.service.agent.Karabiner-Console-User-Server-v3"
        );
}
