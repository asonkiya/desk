import { To, KeyCode, Manipulator, KarabinerRules, Profile, KarabinerConfig, DeviceSetting, Identifiers } from "./types";

export function profilesToConfig(profiles: Profile[]): string {
        const config: KarabinerConfig = {
                global: { show_in_menu_bar: false },
                profiles: profiles.map((p, i) => ({
                        virtual_hid_keyboard: { keyboard_type_v2: "ansi" },
                        // Karabiner needs exactly one selected profile; mark the first.
                        selected: i === 0,
                        ...p,
                })),
        };
        return JSON.stringify(config, null, 2);
}

/** The Hammerspoon CLI (talks to the running instance over hs.ipc). */
// Machine-independent paths only: karabiner.json is committed, so nothing in it
// may name a home folder, the repo's location or a Homebrew prefix. The repo is
// reached through the ~/.config/karabiner link setup.sh makes (Karabiner runs
// shell commands with /bin/sh, which expands $HOME), and hs lives in the app.
export const REPO = '"$HOME/.config/karabiner"';
export const HS_CLI = "/Applications/Hammerspoon.app/Contents/Frameworks/hs/hs";

/**
 * A `to` event that runs a Lua snippet inside Hammerspoon over hs.ipc.
 *
 * This is a BLOCKING round-trip: the `hs` client waits for Hammerspoon's main
 * thread to run the snippet and reply. Fine for one-off chords (zoom(),
 * scratchpad centering), but never attach it to anything that fires per
 * keystroke — if Hammerspoon is busy (it runs hs.execute synchronously during
 * mode sync) or mid-reload, those clients pile up behind it. Use hsEvent for
 * high-frequency signals.
 */
export function hsCall(lua: string): To {
        return { shell_command: `${HS_CLI} -c "${lua}"` };
}

/**
 * A `to` event that signals Hammerspoon through a hammerspoon:// URL, handled
 * by `hs.urlevent.bind(name, fn)` in init.lua. Fire-and-forget: `open -g`
 * hands the URL to the app and returns immediately, never waiting on
 * Hammerspoon's main thread — so it's safe on per-keystroke hooks (the
 * which-key HUD rides on Caps Lock, i.e. every Escape tap).
 */
export function hsEvent(name: string, params: Record<string, string> = {}): To {
        const qs = Object.entries(params)
                .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
                .join("&");
        return { shell_command: `open -g "hammerspoon://${name}${qs ? "?" + qs : ""}"` };
}

/**
 * Which program draws the which-key HUD.
 *   "native"      — hud/ (Swift, Core Animation), reached over Karabiner's
 *                   send_user_command socket. Installed by setup.sh. Default.
 *   "hammerspoon" — the original hs.canvas wheel in hammerspoon/init.lua,
 *                   reached over hammerspoon:// URL events. Still complete;
 *                   flip this to fall back (then `yarn build`).
 */
export type HudRenderer = "native" | "hammerspoon";
export const HUD_RENDERER: HudRenderer = "native";

export type HudMessage =
        | { hud: "show"; layer: string } // sublayer key / Hyper down ("_top" = Hyper alone)
        | { hud: "press"; code: string; menu?: string } // a command fired; `menu` names the wheel it belongs to (usage log)
        | { hud: "hide" }; // key released

/**
 * A `to` event that sends one JSON datagram to the overlay agent (hud/) over
 * Karabiner's send_user_command socket. The payload's top-level key names
 * the overlay (`{ hud: ... }` is the which-key wheel; see hud/Overlay.swift
 * for adding another). Fire-and-forget and about a millisecond: safe on
 * every keystroke. Wrap it in a typed helper per overlay, like hudEvent.
 */
export function userCommand(payload: Record<string, unknown>): To {
        return { send_user_command: { payload } };
}

/**
 * A `to` event that tells the HUD what just happened, through whichever
 * channel HUD_RENDERER needs. Fire-and-forget either way: Karabiner never
 * waits on the renderer, so it's safe on every sublayer toggle and command.
 */
export function hudEvent(message: HudMessage): To {
        if (HUD_RENDERER === "hammerspoon") {
                const params =
                        message.hud === "show" ? { show: message.layer }
                        : message.hud === "press" ? { press: message.code } // no usage log on this renderer
                        : { hide: "1" };
                return hsEvent("hud", params);
        }
        return userCommand(message);
}

/**
 * Icon for a which-key HUD wedge. `symbol` is an SF Symbols name, `app` an
 * app name or path (resolved by the renderer, see hud/), `bundle` a bundle id,
 * `url` a web page whose favicon the renderer fetches and caches.
 * Most commands get one automatically (cheatsheet.ts infers it from the
 * events: volume keys, `open -a`, URLs); set it explicitly to override.
 */
export type HudIcon =
	| { symbol: string }
	| { app: string }
	| { bundle: string }
	| { url: string }
	| { browser: true }; // whatever the default browser is right now (resolved by the agent)

/**
 * Custom way to describe a command in a layer
 */
export interface LayerCommand {
        to: To[];
        to_after_key_up?: To[];
        description?: string;
        conditions?: Manipulator["conditions"];
        icon?: HudIcon;
}

export type HyperKeySublayer = {
        // The ? is necessary, otherwise we'd have to define something for _every_ key code
        [key_code in KeyCode]?: LayerCommand;
} & {
        // `hud: false` opts this sublayer out of the radial which-key HUD. Use it
        // for layers that are held and repeated (cursor movement) rather than
        // looked up — a wheel popping up on every hold there is just noise.
        hud?: false;
        // Icon for this sublayer's wedge on the top-level (Hyper) wheel.
        icon?: HudIcon;
        // Keys to emit first, in this order; the rest follow in object order.
        // Object key order puts digits first ascending ("0" before "1"), which
        // is not how a wheel should read — the games layer wants 1…9, 0.
        order?: KeyCode[];
        // Second steps: tapping one of these keys inside the sublayer switches
        // its keys to the step's commands until the sublayer is released (one
        // step command fired also ends it). Hyper+G - = "remove a game", then a
        // game key. All keyboard: the wheel re-draws as the step's menu.
        steps?: { [key_code in KeyCode]?: SublayerStep };
        // Wedges computed at show time (tmux sessions); see DynamicMenu.
        dynamic?: DynamicMenu;
        // Fired when the sublayer key is tapped and let go with nothing else
        // pressed, inside TAP_MS (shorter than the wheel's hold, so holding to
        // read the wheel and letting go does nothing). Hyper+F tap = last session.
        tap?: LayerCommand;
};

/** How long a sublayer key can be down and still count as a `tap`. */
export const TAP_MS = 300;

/** Sublayer toggles that have a `tap` → its description (read by cheatsheet.ts). */
export const SUBLAYER_TAPS = new WeakMap<Manipulator, string>();

export type SublayerStep = {
        description: string;
        icon?: HudIcon;
        commands?: { [key_code in KeyCode]?: LayerCommand };
        dynamic?: DynamicMenu;
};

/**
 * A menu whose wedges are computed when the wheel is shown. `list` is a shell
 * command printing the items as JSON (`[{key, code, label, icon?}]`, `code`
 * being the key_code the item answers to); the HUD runs it on every show
 * (`provider` in sublayers.json). Karabiner binds each of `keys` to
 * `<run> <key>`, so the two sides must hand out keys the same way — keep that
 * in one script (tmux/sessions.py). `description` is the cheatsheet's one line
 * for the whole set.
 */
export type DynamicMenu = { list: string; run: string; keys: KeyCode[]; description: string };

/** Manipulators generated for a DynamicMenu → its `list` command (read by cheatsheet.ts). */
export const HUD_DYNAMIC = new WeakMap<Manipulator, string>();

/** HyperKeySublayer keys that aren't key bindings. */
const SUBLAYER_META_KEYS = new Set(["hud", "icon", "order", "steps", "dynamic", "tap"]);

/** The HyperKeySublayer entries that are real key bindings (drops the meta keys). */
function sublayerCommands(commands: HyperKeySublayer): KeyCode[] {
        return ordered((Object.keys(commands) as string[]).filter((k) => !SUBLAYER_META_KEYS.has(k)) as KeyCode[], commands.order);
}

/** `keys` with those named in `order` first, in that order (steps share their sublayer's). */
function ordered(keys: KeyCode[], order: KeyCode[] = []): KeyCode[] {
        const first = order.filter((k) => keys.includes(k));
        return [...first, ...keys.filter((k) => !first.includes(k))];
}

/**
 * Explicit HUD icons, keyed by the generated manipulator (a command's, or a
 * sublayer's "Toggle Hyper sublayer" one for its group wedge). Kept out of the
 * manipulator itself so karabiner.json stays schema-clean; cheatsheet.ts
 * reads this while walking the assembled profile.
 */
export const HUD_ICONS = new WeakMap<Manipulator, HudIcon>();

/** Drop the HUD-only `icon` field so it never lands in karabiner.json. */
function stripIcon(cmd: LayerCommand): Omit<LayerCommand, "icon"> {
        const { icon: _icon, ...rest } = cmd;
        return rest;
}

/**
 * Prefix a command's `to` events with a HUD "press" ping so the which-key
 * wheel can light up the wedge that was just triggered (a no-op when no
 * wheel is showing). It goes FIRST: Karabiner only auto-repeats the last
 * event of a `to` list, so appending it would stop held commands (volume,
 * window nudges) from repeating. `menu` is the wheel the binding is listed on
 * in sublayers.json (a sublayer key, "<key>.<step>", "_top", "_keys", a device
 * menu): the agent appends menu + code to the usage log (hud/ Usage.swift),
 * which `yarn usage` reads. One line per press, never per auto-repeat.
 */
function withHudPress(key: KeyCode, to: To[], menu: string, enabled = true): To[] {
        return enabled ? [hudEvent({ hud: "press", code: key, menu }), ...to] : to;
}

/**
 * Hyper + key held shows the current mode's keys wheel — its bare-key bindings,
 * the same wheel that appears on entering the mode — and release hides it.
 * Bind it per mode that has bare keys (`whenMode(...)`); the agent just gets
 * show/hide for the `_keys` menu, so the usual 400 ms hold applies.
 */
export function keysWheelHold(): LayerCommand {
        return {
                description: "Keys wheel (hold)",
                icon: { symbol: "keyboard" },
                to: [hudEvent({ hud: "show", layer: "_keys" })],
                to_after_key_up: [hudEvent({ hud: "hide" })],
        };
}

/**
 * A bare-key remap (no Hyper), gated by `conditions` — a mode's, usually.
 * It gets the same leading HUD press ping as every Hyper binding: cheatsheet.ts
 * collects a mode's bare keys into its `_keys` wheel, which the HUD shows on
 * its own when the mode is entered, and the ping lights the wedge that fired.
 * `icon` overrides the inferred wedge icon (kept in HUD_ICONS, never emitted).
 * `menu` is the HUD menu cheatsheet.ts files the key under (a mode's `_keys`).
 */
export function bareKey(
        key: KeyCode,
        command: LayerCommand,
        conditions: NonNullable<Manipulator["conditions"]>,
        menu = "_keys"
): Manipulator {
        const { icon, conditions: own, to, ...rest } = command;
        const m: Manipulator = {
                type: "basic",
                from: { key_code: key },
                conditions: [...conditions, ...(own ?? [])],
                ...rest,
                to: withHudPress(key, to, menu),
        };
        if (icon) HUD_ICONS.set(m, icon);
        return m;
}

/**
 * Razer Naga V2 HyperSpeed thumb grid. Its 12 side buttons are sent as plain
 * keyboard keys (1 … 9, 0, -, =), the same as the number row except for the
 * device they come from, so the bindings are gated on the device (`device_if`).
 *
 * Matched on Razer's vendor id alone: the product id differs by connection
 * ("Naga V2 HS" over Bluetooth LE is 181, the 2.4 GHz dongle another) and
 * this is the only Razer device here.
 */
export const NAGA_IDENTIFIERS: Identifiers[] = [{ vendor_id: 1678 }];

/**
 * Makes Karabiner grab the Naga, without which none of the above can fire:
 * over Bluetooth it is one device that is both keyboard and pointing device,
 * and Karabiner leaves pointing devices alone unless told otherwise. Device
 * settings match on the whole (vendor, product, is_keyboard,
 * is_pointing_device) tuple — vendor alone matches nothing. Over the dongle
 * the keyboard interface is a keyboard-only device and is grabbed by default.
 * Declared here so a build does not wipe the Settings -> Devices toggle.
 */
export const NAGA_DEVICE_SETTINGS: DeviceSetting[] = [
        { identifiers: { vendor_id: 1678, product_id: 181, is_keyboard: true, is_pointing_device: true }, ignore: false },
];

/**
 * Bare-key bindings that only fire for keys coming from one device, so the
 * same key on every other keyboard is untouched. `name` labels them in the
 * cheatsheet (as "<name> <key>") and names their HUD menu, `_<name lowercased>`
 * (deviceMenu), which lists them in the order written here, 0 after 9. Put
 * the rule ahead of anything else bound to those keys (Trivia's bare digits),
 * since the first match wins.
 */
export function deviceKeys(
        name: string,
        identifiers: Identifiers[],
        bindings: { [key_code in KeyCode]?: LayerCommand }
): KarabinerRules {
        return {
                description: `${name} keys`,
                // JS lists "0" ahead of every other key; the row it sits on ends with it.
                manipulators: ordered(Object.keys(bindings) as KeyCode[], [..."123456789"] as KeyCode[]).map((key) =>
                        bareKey(key, bindings[key]!, [{ type: "device_if", identifiers, description: name }], deviceMenu(name))
                ),
        };
}

/** The HUD menu a device's keys are collected into (cheatsheet.ts). */
export const deviceMenu = (name: string) => `_${name.toLowerCase()}`;

/**
 * Hold a mouse button on one device to show that device's key wheel, as Caps
 * Lock does for the Hyper wheel; a plain click (released within `tapMs`) still
 * goes through as the button itself. The wheel waits out the HUD's own hold
 * delay, so a click never flashes it.
 */
export function deviceWheelHold(
        name: string,
        identifiers: Identifiers[],
        button: string,
        tapMs = 350
): KarabinerRules {
        return {
                description: `${name}: hold ${button} = key wheel`,
                manipulators: [
                        {
                                type: "basic",
                                description: `Show the ${name} key wheel (click = ${button})`,
                                from: { pointing_button: button, modifiers: { optional: ["any"] } },
                                conditions: [{ type: "device_if", identifiers, description: name }],
                                to: [hudEvent({ hud: "show", layer: deviceMenu(name) })],
                                to_after_key_up: [hudEvent({ hud: "hide" })],
                                to_if_alone: [{ pointing_button: button }],
                                parameters: { "basic.to_if_alone_timeout_milliseconds": tapMs },
                        },
                ],
        };
}

/**
 * Create a Hyper Key sublayer, where every command is prefixed with a key
 * e.g. Hyper + O ("Open") is the "open applications" layer, I can press
 * e.g. Hyper + O + G ("Google Chrome") to open Chrome
 */
export function createHyperSubLayer(
        sublayer_key: KeyCode,
        commands: HyperKeySublayer,
        allSubLayerVariables: string[],
        extraConditions: NonNullable<Manipulator["conditions"]> = [],
        // An app's own version of the sublayer (createHyperSubLayers `variant`):
        // its name, and the variables of the variant sublayers made beside it.
        variant?: string,
        variantVariables: string[] = []
): Manipulator[] {
        // The sublayer's name: its variable, and the menu the HUD shows for it.
        const layer = variant ? `${sublayer_key}@${variant}` : sublayer_key;
        const subLayerVariableName = `hyper_sublayer_${layer}`;
        // Step state variables: hyper_sublayer_<key>.<step key>; the menu the
        // HUD shows for a step is named "<key>.<step key>" (cheatsheet.ts).
        const steps = Object.entries(commands.steps ?? {}) as [KeyCode, SublayerStep][];
        // The sublayer key is held while its commands are typed, so a command on
        // that same key could never fire. Refuse it rather than ship a dead binding
        // (trivia/games.json once had a game on g).
        const dynKeys = (d?: DynamicMenu) => d?.keys ?? [];
        if (sublayer_key in commands || dynKeys(commands.dynamic).includes(sublayer_key)
                || steps.some(([, s]) => sublayer_key in (s.commands ?? {}) || dynKeys(s.dynamic).includes(sublayer_key))) {
                throw new Error(`Hyper+${sublayer_key} sublayer binds a command to ${sublayer_key} itself, which is held — pick another key`);
        }
        const stepVar = (k: KeyCode) => `${subLayerVariableName}.${k}`;

        const toggle: Manipulator = {
                        description: `Toggle Hyper sublayer ${sublayer_key}`,
                        type: "basic",
                        from: {
                                key_code: sublayer_key,
                                modifiers: {
                                        optional: ["any"],
                                },
                        },
                        to_after_key_up: [
                                {
                                        set_variable: {
                                                name: subLayerVariableName,
                                                // The default value of a variable is 0: https://karabiner-elements.pqrs.org/docs/json/complex-modifications-manipulator-definition/conditions/variable/
                                                // That means by using 0 and 1 we can filter for "0" in the conditions below and it'll work on startup
                                                value: 0,
                                        },
                                },
                                ...(variant ? [{ set_variable: { name: VARIANT_ACTIVE, value: 0 } }] : []),
                                // A step never outlives the chord that started it.
                                ...steps.map(([k]) => ({ set_variable: { name: stepVar(k), value: 0 } })),
                                // Dismiss the radial which-key HUD when the sublayer key is released.
                                hudEvent({ hud: "hide" }),
                        ],
                        to: [
                                {
                                        set_variable: {
                                                name: subLayerVariableName,
                                                value: 1,
                                        },
                                },
                                ...(variant ? [{ set_variable: { name: VARIANT_ACTIVE, value: 1 } }] : []),
                                // Show the radial which-key HUD for this sublayer (the renderer
                                // waits ~400ms so a fast chord never flashes it). Menu contents
                                // come from hammerspoon/sublayers.json, emitted by cheatsheet.ts.
                                // Fire-and-forget — must not block (see hudEvent).
                                // A `hud: false` sublayer only dismisses whatever wheel is up
                                // (the top-level one, if Hyper was held long enough).
                                commands.hud === false
                                        ? hudEvent({ hud: "hide" })
                                        : hudEvent({ hud: "show", layer }),
                        ],
                        ...(commands.tap && {
                                to_if_alone: commands.tap.to,
                                parameters: { "basic.to_if_alone_timeout_milliseconds": TAP_MS },
                        }),
                        // This enables us to press other sublayer keys in the current sublayer
                        // (e.g. Hyper + O > M even though Hyper + M is also a sublayer)
                        // basically, only trigger a sublayer if no other sublayer is active
                        conditions: [
                                // A variant raises VARIANT_ACTIVE itself, so it checks the
                                // other variants by name instead.
                                ...[...allSubLayerVariables.filter((v) => !variant || v !== VARIANT_ACTIVE), ...variantVariables]
                                        .filter(
                                                (subLayerVariable) => subLayerVariable !== subLayerVariableName
                                        )
                                        .map((subLayerVariable) => ({
                                                type: "variable_if" as const,
                                                name: subLayerVariable,
                                                value: 0,
                                        })),
                                {
                                        type: "variable_if",
                                        name: "hyper",
                                        value: 1,
                                },
                                ...extraConditions,
                        ],
        };
        if (commands.icon) HUD_ICONS.set(toggle, commands.icon);
        if (commands.tap) SUBLAYER_TAPS.set(toggle, commands.tap.description ?? "");

        const inLayer = (extra: NonNullable<Manipulator["conditions"]>): NonNullable<Manipulator["conditions"]> => [
                { type: "variable_if", name: subLayerVariableName, value: 1 },
                ...extra,
                ...extraConditions,
        ];
        // A DynamicMenu's keys, minus any the map binds itself: each runs `<run> <key>`.
        const dynamicCommands = (d: DynamicMenu | undefined, taken: object, conditions: NonNullable<Manipulator["conditions"]>, after: To[] = [], menu: string = layer): Manipulator[] =>
                dynKeys(d).filter((k) => !(k in taken)).map((k) => {
                        const m = command(k, { description: d!.description, to: [{ shell_command: `${d!.run} ${k}` }, ...after] }, conditions, menu);
                        HUD_DYNAMIC.set(m, d!.list);
                        return m;
                });
        const command = (command_key: KeyCode, cmd: LayerCommand, conditions: NonNullable<Manipulator["conditions"]>, menu: string = layer): Manipulator => {
                const m: Manipulator = {
                        ...stripIcon(cmd),
                        type: "basic",
                        from: { key_code: command_key, modifiers: { optional: ["any"] } },
                        to: withHudPress(command_key, cmd.to, menu, commands.hud !== false),
                        conditions,
                };
                if (cmd.icon) HUD_ICONS.set(m, cmd.icon);
                return m;
        };

        return [
                toggle,
                // Step commands first: while a step is on they shadow the plain ones.
                ...steps.flatMap(([stepKey, step]) => {
                        const on = inLayer([{ type: "variable_if", name: stepVar(stepKey), value: 1 }]);
                        const cmds = step.commands ?? {};
                        return [
                                ...ordered(Object.keys(cmds) as KeyCode[], commands.order).map((k) =>
                                        command(k, {
                                                ...cmds[k]!,
                                                to: [...cmds[k]!.to, { set_variable: { name: stepVar(stepKey), value: 0 } }],
                                        }, on, `${layer}.${stepKey}`)
                                ),
                                ...dynamicCommands(step.dynamic, cmds, on, [{ set_variable: { name: stepVar(stepKey), value: 0 } }], `${layer}.${stepKey}`),
                        ];
                }),
                // Define the individual commands that are meant to trigger in the sublayer
                ...sublayerCommands(commands).map((command_key): Manipulator => {
                        // Only triggers while the sublayer variable is 1 (Hyper + sublayer held).
                        return command(command_key, commands[command_key]!, inLayer([]));
                }),
                ...dynamicCommands(commands.dynamic, commands, inLayer([])),
                // Last, the keys that enter a step (so they end the wheel): flip its variable, redraw the wheel as the step's menu.
                ...steps.map(([stepKey, step]) =>
                        command(stepKey, {
                                description: step.description,
                                icon: step.icon,
                                to: [
                                        { set_variable: { name: stepVar(stepKey), value: 1 } },
                                        hudEvent({ hud: "show", layer: `${layer}.${stepKey}` }),
                                ],
                        }, inLayer([]))
                ),
        ];
}

/**
 * Create all hyper sublayers. This needs to be a single function, as well need to
 * have all the hyper variable names in order to filter them and make sure only one
 * activates at a time
 */
export function createHyperSubLayers(
        subLayers: {
                [key_code in KeyCode]?: HyperKeySublayer | LayerCommand;
        },
        // Extra conditions injected into every generated manipulator. Used to gate
        // an entire sublayer set behind a mode variable or an app (whenApp).
        extraConditions: NonNullable<Manipulator["conditions"]> = [],
        // Names these sublayers as one app's own ("iterm"): Hyper+G made with
        // variant "iterm" is the sublayer `g@iterm`, with its own variable and
        // its own HUD menu, so it can sit on the same key as the everywhere
        // Hyper+G without either one's commands firing in the other. Put the
        // variant rules first and gate them with whenApp: first match wins.
        variant?: string
): KarabinerRules[] {
        // Exclusion is over the GLOBAL key set, not just this call's keys, so that
        // sublayers split across multiple createHyperSubLayers calls (e.g. the
        // global o/l/w nav layer) still suppress each other. Keys that aren't
        // actually sublayers have a variable that's always 0, so this is harmless.
        // VARIANT_ACTIVE stands in for every app variant: one is held.
        const allSubLayerVariables = [
                ...ALL_HYPER_SUBLAYER_KEYS.map(generateSubLayerVariableName),
                VARIANT_ACTIVE,
        ];
        const variantVariables = variant
                ? Object.entries(subLayers)
                        .filter(([, value]) => !("to" in value))
                        .map(([key]) => `${generateSubLayerVariableName(key as KeyCode)}@${variant}`)
                : [];

        const direct = (key: KeyCode, value: LayerCommand): Manipulator => {
                const manipulator: Manipulator = {
                        ...stripIcon(value),
                        type: "basic" as const,
                        from: {
                                key_code: key,
                                modifiers: {
                                        optional: ["any"],
                                },
                        },
                        // Lights the wedge on the top-level (Hyper) wheel.
                        to: withHudPress(key, value.to, "_top"),
                        conditions: [
                                {
                                        type: "variable_if",
                                        name: "hyper",
                                        value: 1,
                                },
                                ...allSubLayerVariables.map((subLayerVariable) => ({
                                        type: "variable_if" as const,
                                        name: subLayerVariable,
                                        value: 0,
                                })),
                                ...(value.conditions ?? []),
                                ...extraConditions,
                        ],
                };
                if (value.icon) HUD_ICONS.set(manipulator, value.icon);
                return manipulator;
        };

        return Object.entries(subLayers).map(([key, value]) =>
                "to" in value
                        ? {
                                description: `Hyper Key + ${key}`,
                                manipulators: [direct(key as KeyCode, value)],
                        }
                        : {
                                description: `Hyper Key sublayer "${key}"`,
                                manipulators: createHyperSubLayer(
                                        key as KeyCode,
                                        value,
                                        allSubLayerVariables,
                                        extraConditions,
                                        variant,
                                        variantVariables
                                ),
                        }
        );
}

function generateSubLayerVariableName(key: KeyCode) {
        return `hyper_sublayer_${key}`;
}

/** 1 while any app-variant sublayer (createHyperSubLayers `variant`) is held. */
const VARIANT_ACTIVE = "hyper_sublayer_@";

/** Conditions that hold only while the app with this bundle id is in front. */
export function whenApp(bundleId: string, description: string): NonNullable<Manipulator["conditions"]> {
        return [{
                type: "frontmost_application_if" as const,
                bundle_identifiers: [`^${bundleId.replace(/\./g, "\\.")}$`],
                description,
        }];
}

/** iTerm2 in front: where the terminal keys (profiles/apps.ts) exist. */
export const whenITerm = whenApp("com.googlecode.iterm2", "iTerm2");

// Every key that is (or could be) a Hyper sublayer/command key anywhere in the
// profile. All createHyperSubLayers calls share this as their exclusion set so
// that while any sublayer is held, bindings from other calls are suppressed.
const ALL_HYPER_SUBLAYER_KEYS: KeyCode[] = [
        ..."abcdefghijklmnopqrstuvwxyz".split(""),
        ..."0123456789".split(""),
        "semicolon", "spacebar", "slash", "return_or_enter",
        "hyphen", "open_bracket", "close_bracket", "comma", "period", "quote",
] as KeyCode[];

/**
 * Types a vim command :<command><enter> — assumes already in normal mode
 */
export function vimCmd(command: string): LayerCommand {
        return {
                to: [
                        { key_code: "semicolon", modifiers: ["left_shift"] }, // :
                        ...command.split("").map((char): To => {
                                if (char === "!") return { key_code: "1", modifiers: ["left_shift"] };
                                return { key_code: char as KeyCode };
                        }),
                        { key_code: "return_or_enter" },
                ],
                description: `Vim: :${command}`,
        };
}

/**
 * Types a Claude Code slash command into the focused terminal
 */
export function claudeCmd(command: string): LayerCommand {
        return {
                to: [
                        {
                                shell_command: `osascript -e 'tell application "System Events" to keystroke "${command}" & return'`,
                        },
                ],
                description: `Claude: ${command}`,
        };
}

/**
 * Shortcut for "open" shell command
 */
export function open(...what: string[]): LayerCommand {
        return {
                to: what.map((w) => ({
                        shell_command: `open ${w}`,
                })),
                description: `Open ${what.join(" & ")}`,
        };
}

/**
 * Utility function to create a LayerCommand from a tagged template literal
 * where each line is a shell command to be executed.
 */
export function shell(
        strings: TemplateStringsArray,
        ...values: any[]
): LayerCommand {
        const commands = strings.reduce((acc, str, i) => {
                const value = i < values.length ? values[i] : "";
                const lines = (str + value)
                        .split("\n")
                        .filter((line) => line.trim() !== "");
                acc.push(...lines);
                return acc;
        }, [] as string[]);

        return {
                to: commands.map((command) => ({
                        shell_command: command.trim(),
                })),
                description: commands.join(" && "),
        };
}

/**
 * Creates a persistent mode that can be toggled on/off via variable.
 * Switching is instantaneous (no IPC overhead like profile switching).
 *
 * Usage:
 *   const textEditing = createMode("text_editing");
 *
 *   // In sublayer m: toggle on/off
 *   m: { t: textEditing.enable(), n: textEditing.disable() }
 *
 *   // Wrap rules so they only fire in this mode
 *   ...textEditing.apply([
 *     { description: "...", manipulators: [...] }
 *   ])
 *
 *   // Or add the condition manually to a LayerCommand
 *   { to: [...], conditions: [textEditing.condition] }
 */
export function createMode(name: string) {
        const condition = { type: "variable_if" as const, name, value: 1 };
        const flag = `/tmp/karabiner_mode_${name}`;
        return {
                condition,
                enable: (): LayerCommand => ({
                        to: [
                                { set_variable: { name, value: 1 } },
                                { shell_command: `touch ${flag}` },
                        ],
                        description: `Enable ${name} mode`,
                }),
                disable: (): LayerCommand => ({
                        to: [
                                { set_variable: { name, value: 0 } },
                                { shell_command: `rm -f ${flag}` },
                        ],
                        description: `Disable ${name} mode`,
                }),
                /** Inject the mode condition into every manipulator in the given rules */
                apply: (rules: KarabinerRules[]): KarabinerRules[] =>
                        rules.map((rule) => ({
                                ...rule,
                                manipulators: rule.manipulators.map((m) => ({
                                        ...m,
                                        conditions: [...(m.conditions ?? []), condition],
                                })),
                        })),
        };
}

// ---------------------------------------------------------------------------
// Instant modes
//
// A mode is a variable flipped inside the grabber, which is instantaneous;
// its rules are gated behind a `variable_if` condition. A mode only ADDS keys
// (Reading's and Trivia's bare keys): the Hyper layer is the same everywhere.
// Keys that belong to one app are not a mode — they are gated on the app
// being in front (whenApp, profiles/apps.ts), so there is nothing to switch.
//
// Each mode writes a /tmp/karabiner_mode_<name> flag so external indicators
// (SwiftBar menubar plugin, tmux status bar) can show the active mode.
// ---------------------------------------------------------------------------

export const MODE_NAMES = ["reading", "trivia"] as const;
export type ModeName = (typeof MODE_NAMES)[number];

const MODE_LABELS: Record<ModeName | "normal", string> = {
        reading: "Reading",
        trivia: "Trivia",
        normal: "Normal",
};

/** Conditions that hold only while the given mode is active. */
export function whenMode(mode: ModeName): NonNullable<Manipulator["conditions"]> {
        return [{ type: "variable_if" as const, name: mode, value: 1 }];
}

/** Condition: the Hyper key is not held. Gates bare-key mode remaps so they
 *  don't fire while a Hyper sublayer chord is in progress. */
export const hyperNotHeld = {
        type: "variable_if" as const,
        name: "hyper",
        value: 0,
};

/**
 * Instantly switch modes: set the target mode variable to 1 and all others to
 * 0 (mutual exclusion), update the /tmp flag files for indicators, refresh the
 * tmux status bar, and fire a macOS notification. No config reload — instant.
 */
export function switchMode(target: ModeName | "normal"): LayerCommand {
        const setVars: To[] = MODE_NAMES.map((m) => ({
                set_variable: { name: m, value: m === target ? 1 : 0 },
        }));
        const flags = MODE_NAMES.map((m) =>
                m === target
                        ? `touch /tmp/karabiner_mode_${m}`
                        : `rm -f /tmp/karabiner_mode_${m}`
        ).join("; ");
        const label = MODE_LABELS[target];
        // No banner notification — the SwiftBar menubar + tmux status (both fed
        // by the /tmp flag files + tmux refresh) are the mode indicators.
        const shell = `${flags}; tmux refresh-client -S 2>/dev/null`;
        return {
                to: [...setVars, { shell_command: shell }],
                description: `Switch to ${label} mode`,
        };
}

/**
 * Shortcut for managing window sizing
 */
export function window(name: string): LayerCommand {
        return {
                to: [
                        {
                                shell_command: `open -g raycast://extensions/raycast/window-management/${name}`,
                        },
                ],
                description: `Window: ${name}`,
        };
}

/**
 * Shortcut for "Open an app" command (of which there are a bunch)
 */
export function app(name: string): LayerCommand {
        return open(`-a '${name}.app'`);
}

// Resolved at keypress: LaunchServices' handler for https:// is asked for its
// app and that app is activated (no new tab). Nothing here names a browser, so
// switching the system default is the whole migration.
export const DEFAULT_BROWSER_SH =
        `open "$(osascript -l JavaScript -e 'ObjC.import("AppKit"); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://")).path.js')"`;

export function browser(): LayerCommand {
        return {
                description: "Open default browser",
                icon: { browser: true },
                to: [{ shell_command: DEFAULT_BROWSER_SH }],
        };
}

/**
 * Create a double-tap rule for a key that triggers a LayerCommand.
 * The action only fires if the key is pressed twice within `delayMs` milliseconds.
 */
export function doubleTap(
        key: KeyCode,
        command: LayerCommand,
        delayMs: number = 300,
        extraConditions: NonNullable<Manipulator["conditions"]> = []
): KarabinerRules {
        const variable = `double_tap_${key}`;
        return {
                description: `Double tap ${key}: ${command.description ?? ""}`,
                manipulators: [
                        // Second tap: fire the action and reset the variable
                        {
                                type: "basic",
                                from: {
                                        key_code: key,
                                        modifiers: { optional: ["any"] },
                                },
                                to: [
                                        ...command.to,
                                        { set_variable: { name: variable, value: 0 } },
                                ],
                                conditions: [
                                        { type: "variable_if", name: variable, value: 1 },
                                        ...extraConditions,
                                ],
                        },
                        // First tap: set the variable; reset it if the delay expires without a second tap
                        {
                                type: "basic",
                                from: {
                                        key_code: key,
                                        modifiers: { optional: ["any"] },
                                },
                                to: [{ set_variable: { name: variable, value: 1 } }],
                                to_delayed_action: {
                                        to_if_invoked: [{ set_variable: { name: variable, value: 0 } }],
                                        to_if_canceled: [{ set_variable: { name: variable, value: 0 } }],
                                },
                                parameters: {
                                        "basic.to_delayed_action_delay_milliseconds": delayMs,
                                },
                                conditions: extraConditions.length > 0 ? extraConditions : undefined,
                        },
                ],
        };
}

/**
 * Shortcut for opening something and switching to a profile
 */
/**
 * Generates a sublayer where every key fires Cmd + that key.
 * Use as: c: cmdSublayer("c") to make Hyper + C + key = Cmd + key. `own` is
 * the sublayer's key, left out: it is held, so Hyper + C + C could never fire.
 */
export function cmdSublayer(own: KeyCode): { [key_code in KeyCode]?: LayerCommand } {
        const keys = ([
                ..."abcdefghijklmnopqrstuvwxyz",
                ..."1234567890",
        ] as KeyCode[]).filter((k) => k !== own);
        return Object.fromEntries(
                keys.map((k) => [
                        k,
                        {
                                description: `Cmd+${k.toUpperCase()}`,
                                to: [{ key_code: k, modifiers: ["right_command"] as const }],
                        },
                ])
        );
}

/**
 * Chain a series of actions into a single shell command with delays.
 * Each step is one of:
 *   - key("5", ["command", "shift"])  — keystroke via osascript
 *   - click(x, y)                     — click at coordinates
 *   - drag(x1, y1, x2, y2)           — drag from one point to another
 *   - scroll(direction, clicks)       — scroll up/down/left/right
 *   - delay(ms)                       — pause in seconds
 *   - run("shell command")            — arbitrary shell command
 *   - type("text")                    — type text via osascript
 *   - keyCode(code)                   — press a key code (e.g. 36 for return)
 *
 * Usage:
 *   chain("Take screenshot and translate", [
 *     key("5", ["command", "shift"]),
 *     delay(500),
 *     keyCode(36),
 *     delay(1500),
 *     drag(1970, 1248, 1449, 617),
 *     run("open -a 'Preview.app'"),
 *   ])
 */
export const CLICLICK = "PATH=/opt/homebrew/bin:/usr/local/bin:$PATH cliclick";

type ChainStep =
        | { type: "key"; key: string; modifiers?: string[] }
        | { type: "keyCode"; code: number; modifiers?: string[] }
        | { type: "click"; x: number; y: number }
        | { type: "drag"; x1: number; y1: number; x2: number; y2: number }
        | { type: "scroll"; direction: "up" | "down" | "left" | "right"; clicks?: number }
        | { type: "delay"; ms: number }
        | { type: "run"; command: string }
        | { type: "type"; text: string }
        | { type: "nativeKey"; key_code: KeyCode; modifiers?: string[] };

export function key(k: string, modifiers?: string[]): ChainStep {
        return { type: "key", key: k, modifiers };
}
export function keyCode(code: number, modifiers?: string[]): ChainStep {
        return { type: "keyCode", code, modifiers };
}
export function click(x: number, y: number): ChainStep {
        return { type: "click", x, y };
}
export function drag(x1: number, y1: number, x2: number, y2: number): ChainStep {
        return { type: "drag", x1, y1, x2, y2 };
}
export function scroll(direction: "up" | "down" | "left" | "right", clicks: number = 3): ChainStep {
        return { type: "scroll", direction, clicks };
}
export function delay(ms: number): ChainStep {
        return { type: "delay", ms };
}
export function run(command: string): ChainStep {
        return { type: "run", command };
}
export function type(text: string): ChainStep {
        return { type: "type", text };
}
export function nativeKey(key_code: KeyCode, modifiers?: string[]): ChainStep {
        return { type: "nativeKey", key_code, modifiers };
}

function stepToShell(step: ChainStep): string {
        switch (step.type) {
                case "key": {
                        const mods = step.modifiers?.map((m) => `${m} down`).join(", ") ?? "";
                        const using = mods ? ` using {${mods}}` : "";
                        return `osascript -e 'tell application "System Events" to keystroke "${step.key}"${using}'`;
                }
                case "keyCode": {
                        const mods = step.modifiers?.map((m) => `${m} down`).join(", ") ?? "";
                        const using = mods ? ` using {${mods}}` : "";
                        return `osascript -e 'tell application "System Events" to key code ${step.code}${using}'`;
                }
                case "click":
                        return `${CLICLICK} c:${step.x},${step.y}`;
                case "drag":
                        return `${CLICLICK} dd:${step.x1},${step.y1} dm:${step.x2},${step.y2} du:${step.x2},${step.y2}`;
                case "scroll": {
                        const dir = step.direction;
                        const n = step.clicks ?? 3;
                        const scrollCmd = dir === "up" ? `key code 126` : dir === "down" ? `key code 125` : dir === "left" ? `key code 123` : `key code 124`;
                        return Array(n).fill(`osascript -e 'tell application "System Events" to ${scrollCmd}'`).join(" && ");
                }
                case "delay":
                        return `sleep ${step.ms / 1000}`;
                case "run":
                        return step.command;
                case "type":
                        return `osascript -e 'tell application "System Events" to keystroke "${step.text}"'`;
        }
}

export function chain(description: string, steps: ChainStep[]): LayerCommand {
        // Split into leading native key events (fired by Karabiner directly)
        // and the rest (bundled into a single shell command).
        // Once we hit a delay or non-native step, everything from there goes to shell.
        const toEvents: To[] = [];
        let shellStart = 0;

        for (let i = 0; i < steps.length; i++) {
                if (steps[i].type === "nativeKey") {
                        const s = steps[i] as { type: "nativeKey"; key_code: KeyCode; modifiers?: string[] };
                        toEvents.push({
                                key_code: s.key_code,
                                ...(s.modifiers ? { modifiers: s.modifiers } : {}),
                        } as To);
                        shellStart = i + 1;
                } else {
                        break;
                }
        }

        const shellSteps = steps.slice(shellStart);
        if (shellSteps.length > 0) {
                const cmd = shellSteps.map(stepToShell).join(" && ");
                toEvents.push({ shell_command: cmd });
        }

        return {
                to: toEvents,
                description,
        };
}

export function appAndSwitch(name: string, profileName: string): LayerCommand {
        return openAndSwitch(`-a '${name}.app'`, profileName);
}

/**
 * Shortcut for opening something and switching to a profile
 */
export function openAndSwitch(what: string, profileName: string): LayerCommand {
        return {
                to: [
                        {
                                // karabiner_cli moved into the app bundle in v17; fall back to the old path.
                                shell_command: `open ${what} && K=/Applications/Karabiner-Elements.app/Contents/Helpers/karabiner_cli; [ -x "$K" ] || K="/Library/Application Support/org.pqrs/Karabiner-Elements/bin/karabiner_cli"; "$K" --select-profile "${profileName}"`,
                        },
                ],
                description: `Open ${what} & switch to profile: ${profileName}`,
        };
}
