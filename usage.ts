// `yarn usage [days]` — which bindings get pressed, and which never do.
//
// The overlay agent (hud/ Usage.swift) appends one line per binding press to
// ~/Library/Application Support/desk/usage.tsv: time, mode, menu,
// key code, frontmost app. This counts those lines against
// hammerspoon/sublayers.json (the same per-mode menus the HUD draws), so a
// press is named the way the wheel names it and anything on a wheel that has
// no line is listed as never used. Layers with `hud: false` (the movement
// layers) send no press ping and are not counted either way.
import fs from "fs";
import os from "os";
import path from "path";

type Item = { key: string; code: string; label: string; group?: boolean; app?: string[] };
type Menu = { title: string; items: Item[]; provider?: string };
type Data = Record<string, Record<string, Menu>>;

const LOG = process.env.USAGE_LOG ?? path.join(os.homedir(), "Library/Application Support/desk/usage.tsv");
const menus: Data = JSON.parse(fs.readFileSync("hammerspoon/sublayers.json", "utf8"));
// Lines logged in a mode that no longer exists (Programming, now keys gated
// to iTerm) are read against Normal.
const data: Data = new Proxy(menus, { get: (t, mode: string) => t[mode] ?? t.normal });

const keyLabel = (code: string) => ({ hyphen: "-", equal_sign: "=", spacebar: "Space" }[code] ?? code.toUpperCase());
const modeLabel = (mode: string) => mode[0].toUpperCase() + mode.slice(1);

// The keys that reach a menu: "o" -> "Hyper O", "g.hyphen" -> "Hyper G -",
// "g@iterm" -> "Hyper G" (an app's own sublayer), "_top" -> "Hyper", "_keys" ->
// the mode's name, "_naga" -> the menu's title.
function prefix(mode: string, menu: string): string {
        if (menu === "_top") return "Hyper";
        if (menu === "_keys") return modeLabel(mode);
        if (menu.startsWith("_")) return data[mode]?.[menu]?.title ?? menu.slice(1);
        return `Hyper ${menu.split(".").map((k) => keyLabel(k.split("@")[0])).join(" ")}`;
}

// The item a press hit: the one gated to the frontmost app if there is one,
// else the ungated one (the HUD's own rule, Model.swift `visible`).
function resolve(mode: string, menu: string, code: string, app: string): Item | undefined {
        const items = (data[mode]?.[menu]?.items ?? []).filter((i) => i.code === code);
        return items.find((i) => i.app?.some((re) => new RegExp(re).test(app))) ?? items.find((i) => !i.app);
}

const days = Number(process.argv[2]) || 0;
const since = days ? Date.now() - days * 86_400_000 : 0;
const lines = fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").split("\n").filter(Boolean) : [];

const counts = new Map<string, number>();
let total = 0;
let first = "";
let last = "";
for (const line of lines) {
        const [time, mode, menu, code, app = ""] = line.split("\t");
        if (!code || Date.parse(time) < since) continue;
        const item = resolve(mode, menu, code, app);
        // A dynamic menu's wedges exist only while it is shown: name it by its title.
        const label = item?.label ?? (data[mode]?.[menu]?.provider ? data[mode][menu].title : "(no longer bound)");
        const name = `${prefix(mode, menu)} ${item?.key ?? keyLabel(code)}\t${label}`;
        counts.set(name, (counts.get(name) ?? 0) + 1);
        total++;
        first ||= time;
        last = time;
}

if (!total) {
        console.log(`No presses logged${days ? ` in the last ${days} days` : ""} (${LOG}).`);
        process.exit(0);
}

const row = (n: number | string, name: string) => {
        const [keys, label] = name.split("\t");
        return `${String(n).padStart(6)}  ${keys.padEnd(18)} ${label}`;
};

console.log(`${total} presses, ${first.slice(0, 10)} to ${last.slice(0, 10)}\n`);
console.log("Used");
for (const [name, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(row(n, name));

const unused = new Set<string>();
for (const [mode, modeMenus] of Object.entries(menus))
        for (const [menu, { items }] of Object.entries(modeMenus))
                for (const i of items) {
                        const name = `${prefix(mode, menu)} ${i.key}\t${i.label}`;
                        if (!i.group && !counts.has(name)) unused.add(name);
                }
console.log(`\nNever used (${unused.size})`);
for (const name of [...unused].sort()) console.log(row("", name));
