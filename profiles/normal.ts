import { KarabinerRules, Profile } from "../types";
import { createHyperSubLayers, app, open,
        deviceKeys, deviceWheelHold, NAGA_IDENTIFIERS, NAGA_DEVICE_SETTINGS, window, cmdSublayer, switchMode, appAndSwitchMode, whenNormal, whenMode, hudEvent, keysWheelHold, browser, whenNotMode } from "../utils";
import { vimMode, vimModeRules } from "./vim-mode";
import { programmingRules } from "./programming";
import { readingRules } from "./reading";
import { triviaRules, gamesSublayer } from "./trivia";
import { sessionsSublayer } from "./sessions";

const rules: KarabinerRules[] = [
        // Razer Naga thumb grid: its 12 buttons arrive as the keys 1 … 0 - =,
        // gated here to the mouse so the real number row is untouched. First,
        // so it wins over every other binding of those keys (Trivia's digits).
        //     1  2  3   browser / iTerm / Claude
        //     4  5  6   ZenNotes / Discord / WhatsApp
        //     7  8  9   clipboard history / undo / redo
        //     0  -  =   copy / paste / cut
        deviceKeys("Naga", NAGA_IDENTIFIERS, {
                "1": browser(),
                "2": app("iTerm"),
                "3": app("Claude"),
                "4": app("ZenNotes"),
                "5": app("Discord"),
                "6": open("/Applications/WhatsApp.localized/WhatsApp.app"),
                "7": { ...open("raycast://extensions/raycast/clipboard-history/clipboard-history"), description: "Clipboard history" },
                "8": { description: "Undo", to: [{ key_code: "z", modifiers: ["right_command"] }] },
                "9": { description: "Redo", icon: { symbol: "arrow.uturn.forward" }, to: [{ key_code: "z", modifiers: ["right_command", "right_shift"] }] },
                "0": { description: "Copy", to: [{ key_code: "c", modifiers: ["right_command"] }] },
                hyphen: { description: "Paste", to: [{ key_code: "v", modifiers: ["right_command"] }] },
                equal_sign: { description: "Cut", icon: { symbol: "scissors" }, to: [{ key_code: "x", modifiers: ["right_command"] }] },
        }),
        // Hold the middle button: the wheel of those 12. A click is still a click.
        deviceWheelHold("Naga", NAGA_IDENTIFIERS, "button3"),
        // Define the Hyper key itself
        {
                description: "Hyper Key (⌃⌥⇧⌘)",
                manipulators: [
                        {
                                description: "Caps Lock -> Hyper Key",
                                from: {
                                        key_code: "caps_lock",
                                        modifiers: {
                                                optional: ["any"],
                                        },
                                },
                                to: [
                                        {
                                                set_variable: {
                                                        name: "hyper",
                                                        value: 1,
                                                },
                                        },
                                        // Hold Hyper alone for a beat -> radial map of the whole
                                        // Hyper layer (sublayers on the inner ring, direct commands
                                        // on the outer). A quick tap/chord never shows it. This
                                        // fires on EVERY Caps Lock tap (= Escape), so it must be a
                                        // non-blocking ping (hudEvent), never a blocking `hs -c`.
                                        hudEvent({ hud: "show", layer: "_top" }),
                                ],
                                to_after_key_up: [
                                        {
                                                set_variable: {
                                                        name: "hyper",
                                                        value: 0,
                                                },
                                        },
                                        hudEvent({ hud: "hide" }),
                                ],
                                to_if_alone: [
                                        {
                                                key_code: "escape",
                                        },
                                ],
                                type: "basic",
                        },
                ],
        },
        // iTerm2: Hyper + B -> Ctrl+B (tmux prefix)
        {
                description: "iTerm2: Hyper + B -> Tmux Prefix (Ctrl+B)",
                manipulators: [
                        {
                                type: "basic",
                                from: {
                                        key_code: "b",
                                        modifiers: {
                                                optional: ["any"],
                                        },
                                },
                                to: [
                                        {
                                                key_code: "b",
                                                modifiers: ["left_control"],
                                        },
                                ],
                                conditions: [
                                        {
                                                type: "variable_if",
                                                name: "hyper",
                                                value: 1,
                                        },
                                        {
                                                type: "frontmost_application_if",
                                                bundle_identifiers: ["^com\\.googlecode\\.iterm2$"],
                                                description: "iTerm2",
                                        },
                                ],
                        },
                ],
        },
        ...createHyperSubLayers({
                semicolon: open("raycast://extensions/Keyruu/zen-browser/open-workspace"),
                spacebar: app("Raycast"),
                // l (lookup), o (open apps) and w (window) are GLOBAL — see the
                // block below, spread after the mode fragments so they work in
                // every mode (and mode overrides can win where needed).

                // s = "System"
                s: {
                        icon: { symbol: "slider.horizontal.3" },
                        i: {
                                to: [
                                        {
                                                key_code: "volume_increment",
                                        },
                                ],
                        },
                        k: {
                                to: [
                                        {
                                                key_code: "volume_decrement",
                                        },
                                ],
                        },
                        m: {
                                to: [
                                        {
                                                key_code: "mute",
                                        },
                                ],
                        },
                        u: {
                                to: [
                                        {
                                                key_code: "display_brightness_increment",
                                        },
                                ],
                        },
                        j: {
                                to: [
                                        {
                                                key_code: "display_brightness_decrement",
                                        },
                                ],
                        },
                        p: {
                                to: [
                                        {
                                                key_code: "play_or_pause",
                                        },
                                ],
                        },
                        // "C"amera (via Raycast's system extension)
                        c: { ...open("raycast://extensions/raycast/system/open-camera"), icon: { symbol: "video.fill" } },
                        // "H"earbuds control via Raycast's Airpods Noise Control extension
                        h: { ...open("raycast://extensions/chrahe/airpods-noise-control/index"), icon: { symbol: "airpodspro" } },

                        // 'v'oice
                        v: {
                                icon: { symbol: "mic.fill" },
                                to: [
                                        {
                                                key_code: "spacebar",
                                                modifiers: ["left_option"],
                                        },
                                ],
                        },

                },

                // v = "moVe" which isn't "m" because we want it to be on the left hand
                // so that hjkl work like they do in vim
                v: {
                        hud: false, // held-and-repeated movement layer; no which-key wheel
                        h: {
                                to: [{ key_code: "left_arrow" }],
                        },
                        j: {
                                to: [{ key_code: "down_arrow" }],
                        },
                        k: {
                                to: [{ key_code: "up_arrow" }],
                        },
                        l: {
                                to: [{ key_code: "right_arrow" }],
                        },
                        // Magicmove via homerow.app
                        m: {
                                to: [{ key_code: "f", modifiers: ["right_control"] }],
                                // TODO: Trigger Vim Easymotion when VSCode is focused
                        },
                        // Scroll mode via homerow.app
                        s: {
                                to: [{ key_code: "j", modifiers: ["right_control"] }],
                        },
                        d: {
                                to: [{ key_code: "d", modifiers: ["right_shift", "right_command"] }],
                        },
                        w: { description: "Move word forward", to: [{ shell_command: `osascript -e 'tell application "System Events" to key code 124 using option down'` }] },
                        b: { description: "Move word backward", to: [{ shell_command: `osascript -e 'tell application "System Events" to key code 123 using option down'` }] },
                        close_bracket: {
                                to: [{ key_code: "page_down" }],
                        },
                        open_bracket: {
                                to: [{ key_code: "page_up" }],
                        },
                },

                // WhatsApp: Hyper+hjk; -> Cmd+1234 (chat switching)
                // Note: l is taken by the lookup sublayer, so ; is used for Cmd+4
                h: { to: [{ key_code: "1", modifiers: ["right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^net\\.whatsapp\\.WhatsApp$"] }] },
                j: { to: [{ key_code: "2", modifiers: ["right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^net\\.whatsapp\\.WhatsApp$"] }] },
                k: { to: [{ key_code: "3", modifiers: ["right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^net\\.whatsapp\\.WhatsApp$"] }] },

                // a = "AI" tools
                a: {
                        icon: { symbol: "sparkles" },
                        c: app("Claude"),
                        g: app("ChatGPT"),
                },

                // m = "Modes" — enter a mode from Normal. (From within a mode,
                // bare Hyper+M jumps back to Normal; see the escape hatches below.)
                m: {
                        icon: { symbol: "switch.2" },
                        p: switchMode("programming"),
                        r: switchMode("reading"),
                        t: switchMode("trivia"),
                },

                // c = Cmd + key passthrough
                c: { icon: { symbol: "command" }, ...cmdSublayer("c") },

                // y/p/u = copy/paste/undo (vim-style)
                y: { description: "Copy (Cmd+C)", to: [{ key_code: "c", modifiers: ["right_command"] }] },
                p: { description: "Paste (Cmd+V)", to: [{ key_code: "v", modifiers: ["right_command"] }] },
                u: { description: "Undo (Cmd+Z)", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "z" using command down'` }] },

                // r = "Raycast"
                r: {
                        icon: { app: "Raycast" },
                        // Desk (raycast/): straight into each list, no searching for it.
                        c: { ...open("raycast://extensions/asonkiya/karabiner-config-widgets/sessions"), description: "Claude sessions", icon: { symbol: "sparkles" } },
                        t: { ...open("raycast://extensions/asonkiya/karabiner-config-widgets/tmux-sessions"), description: "tmux sessions", icon: { symbol: "terminal" } },
                        p: { ...open("raycast://extensions/asonkiya/karabiner-config-widgets/projects"), description: "Projects", icon: { symbol: "folder" } },
                },

                slash: { description: "Find (Cmd+F)", to: [{ key_code: "f", modifiers: ["right_command"] }] },

                // f -> Cmd+L
                f: { description: "Cmd+L", to: [{ key_code: "l", modifiers: ["left_command"] }] },

                // Quick window actions
                q: { description: "Cmd+Q (Quit)", to: [{ key_code: "q", modifiers: ["right_command"] }] },
                d: { description: "Cmd+W (Close)", to: [{ key_code: "w", modifiers: ["right_command"] }] },
                n: { description: "Cmd+T (New Tab)", to: [{ key_code: "t", modifiers: ["right_command"] }] },
        }, whenNormal),

        // Escape hatch: from within ANY mode, bare Hyper+M jumps back to Normal
        // (one per mode since Karabiner conditions can't OR). Gated to each mode
        // so in Normal, Hyper+M is the mode-enter sublayer above instead.
        ...createHyperSubLayers({ m: switchMode("normal") }, whenMode("programming")),
        ...createHyperSubLayers({ m: switchMode("normal") }, whenMode("reading")),
        ...createHyperSubLayers({ m: switchMode("normal") }, whenMode("trivia")),

        // Hyper+Space held brings back the mode's keys wheel (the one shown on
        // entering the mode) — one per mode with bare keys. In Normal,
        // Hyper+Space is Raycast.
        ...createHyperSubLayers({ spacebar: keysWheelHold() }, whenMode("reading")),
        ...createHyperSubLayers({ spacebar: keysWheelHold() }, whenMode("trivia")),
        // Hyper+G = the trivia games wheel (profiles/trivia.ts), everywhere
        // except Programming, whose Hyper+G is Git.
        ...createHyperSubLayers({ g: gamesSublayer }, whenNotMode("programming")),
        // Hyper+J = tmux sessions (profiles/sessions.ts): anywhere in
        // Programming, and inside iTerm2 whatever the mode.
        ...createHyperSubLayers({ j: sessionsSublayer }, whenMode("programming")),
        ...createHyperSubLayers({ j: sessionsSublayer }, [
                { type: "frontmost_application_if", bundle_identifiers: ["^com\\.googlecode\\.iterm2$"], description: "iTerm2" },
        ]),

        // Vim mode toggle — available in every mode (Hyper+Enter to enter,
        // i or Escape to exit; see vimModeRules).
        ...createHyperSubLayers({ return_or_enter: vimMode.enable() }),

        // Mode-specific rules, each gated behind its own mode variable.
        ...programmingRules,
        ...readingRules,
        ...triviaRules,

        // Global navigation: scratchpad (e), lookup (l), open apps (o),
        // window (w) — available in EVERY mode so you can always jump to
        // another app / manage windows.
        // Spread AFTER the mode fragments so a mode's per-key override (e.g.
        // Programming's O+G = Godot) wins over the global default here.
        ...createHyperSubLayers({
                // e = floating nvim scratchpad. Sends F18 (summoning the iTerm
                // "Scratchpad" hotkey window — iterm/scratchpad.json, symlinked
                // into iTerm's DynamicProfiles), then has Hammerspoon center it
                // on the mouse's screen. Same key toggles it away.
                e: {
                        description: "Scratchpad (floating nvim, centered)",
                        icon: { symbol: "square.and.pencil" },
                        to: [
                                { key_code: "f18" },
                                { shell_command: `/opt/homebrew/bin/hs -c "scratchCenter()"` },
                        ],
                },
                // i = "Ideas" capture. Sends F19 (summoning the iTerm "Ideas"
                // hotkey window — iterm/ideas.json): a fresh timestamped
                // idea file in the Obsidian vault each time, committed to disk
                // when the window loses focus. See iterm/ideas.lua.
                i: {
                        description: "Idea capture (floating nvim, centered)",
                        icon: { symbol: "lightbulb" },
                        to: [
                                { key_code: "f19" },
                                { shell_command: `/opt/homebrew/bin/hs -c "hotkeyCenter('Ideas')"` },
                        ],
                },
                // t = "Todo" list. Sends F20 (summoning the iTerm "Todo" hotkey
                // window — iterm/todo.json): a single persistent todo file in
                // the Obsidian vault, autosaved on focus loss. See iterm/todo.lua.
                t: {
                        description: "Todo list (floating nvim, centered)",
                        icon: { symbol: "checklist" },
                        to: [
                                { key_code: "f20" },
                                { shell_command: `/opt/homebrew/bin/hs -c "hotkeyCenter('Todo')"` },
                        ],
                },
                // = / - = pinch-to-zoom via synthetic magnify gestures (real
                // trackpad gesture, not a keystroke). Hammerspoon's zoom() posts
                // the gesture, falling back to ⌘=/⌘− for gesture-blind apps
                // (Chromium/Electron). See hammerspoon/init.lua.
                equal_sign: {
                        description: "Zoom in (pinch gesture)",
                        icon: { symbol: "plus.magnifyingglass" },
                        to: [{ shell_command: `/opt/homebrew/bin/hs -c "zoom('in')"` }],
                },
                hyphen: {
                        description: "Zoom out (pinch gesture)",
                        icon: { symbol: "minus.magnifyingglass" },
                        to: [{ shell_command: `/opt/homebrew/bin/hs -c "zoom('out')"` }],
                },
                // l = "L"ookup. Plain opens: with Zen's Settings > Links sending links
                // from other apps to a Little Window, each lands in one.
                l: {
                        icon: { symbol: "globe" },
                        i: open("https://www.instagram.com/direct/t/5082114295174947/"),
                        d: app("Photo Booth"),
                        y: open("https://youtube.com"),
                        m: open("https://music.youtube.com"),
                        t: open("https://mychtransit.org/map"),
                        n: open("http://localhost:8080/"),
                        s: open("https://twitch.tv"),
                        c: open("https://canvas.unc.edu"),
                        g: open("https://github.com"),
                },
                // o = "Open" applications
                o: {
                        icon: { symbol: "square.grid.2x2" },
                        g: browser(),
                        e: app("Microsoft Outlook"),
                        d: app("Discord"),
                        n: app("ZenNotes"),
                        t: appAndSwitchMode("iTerm", "programming"),
                        z: app("zoom.us"),
                        f: app("Finder"),
                        m: app("Messages"),
                        p: app("iPhone Mirroring"),
                        c: app("Screenshot"),
                        v: app("Surfshark"),
                        // I will never understand why WhatsApp doesn't have a proper Mac app, but this is the best we can do for now
                        w: open("/Applications/WhatsApp.localized/WhatsApp.app"),
                },
                // w = "Window"
                w: {
                        icon: { symbol: "macwindow" },
                        semicolon: { description: "Window: Hide", to: [{ key_code: "h", modifiers: ["right_command"] }] },
                        j: { description: "Window: Ctrl + Left Arrow", to: [{ key_code: "left_arrow", modifiers: ["control"] }] },
                        k: { description: "Window: Ctrl + Right Arrow", to: [{ key_code: "right_arrow", modifiers: ["control"] }] },
                        m: window("maximize"),
                        f: { description: "Window: Fullscreen", to: [{ key_code: "f", modifiers: ["right_control", "right_command"] }] },
                        // Zoom using u and i for shift plus and minus for better ergonomics
                        i: { description: "Window: Zoom In", to: [{ key_code: "equal_sign", modifiers: ["right_shift", "right_command"] }] },
                        o: { description: "Window: Zoom Out", to: [{ key_code: "hyphen", modifiers: ["right_shift", "right_command"] }] },
                        // u = Mission Control (3-finger swipe up), n = App Exposé (3-finger down)
                        u: { description: "Mission Control", to: [{ key_code: "mission_control" }] },
                        n: { description: "App Exposé", to: [{ key_code: "down_arrow", modifiers: ["control"] }] },
                        // l = Cmd+Tab app switcher
                        l: { description: "App Switcher (Cmd+Tab)", to: [{ key_code: "tab", modifiers: ["right_command"] }] },
                },
        }),

        // App Switcher (browse mode): a dual-role Hyper+X. (X because Hyper+T is
        // now the Todo list; X is free in every mode.)
        //   • Tap Hyper+X   -> Cmd+Tab (quick switch to previous app)
        //   • Hold Hyper+X  -> holds Cmd down; while held, tap Tab / Shift+Tab
        //     to cycle through the switcher, then release to pick the highlight.
        // Placed after the sublayers so sublayer chords still win while a
        // sublayer is held; here `x` only fires the switcher when no sublayer is
        // active (their vars are 0, so those rules above don't match first).
        {
                description: "App Switcher: tap Hyper+X = switch, hold = browse (Cmd held)",
                manipulators: [
                        {
                                type: "basic",
                                from: { key_code: "x", modifiers: { optional: ["any"] } },
                                to_if_alone: [{ key_code: "tab", modifiers: ["left_command"] }],
                                to_if_held_down: [{ key_code: "left_command" }],
                                parameters: { "basic.to_if_held_down_threshold_milliseconds": 150 },
                                conditions: [{ type: "variable_if", name: "hyper", value: 1 }],
                        },
                ],
        },

        // Vim mode (Hyper+Enter to enter, I or Escape to exit)
        ...vimModeRules,
];

export const normalProfile: Profile = {
        name: "Normal",
        virtual_hid_keyboard: {
                keyboard_type_v2: "ansi",
        },
        complex_modifications: {
                rules,
        },
        // Have Karabiner grab the Naga, or its thumb-grid bindings never fire.
        devices: NAGA_DEVICE_SETTINGS,
};
