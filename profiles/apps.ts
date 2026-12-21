import { KarabinerRules } from "../types";
import { createHyperSubLayers, claudeCmd, vimCmd, whenApp, whenITerm } from "../utils";
import { movement } from "./movement";

// Keys that exist only while one app is in front. Karabiner checks the app on
// every press, so there is no mode to enter or leave: the Hyper layer
// (normal.ts) is the same everywhere, and these sit ahead of it in the rule
// list so they win the keys they share with it, inside their app only.

// Godot: workspace switching (Ctrl+Cmd+1-5), and run / build.
export const godotRules: KarabinerRules[] = createHyperSubLayers({
        1: { to: [{ key_code: "1", modifiers: ["left_control", "right_command"] }] },
        2: { to: [{ key_code: "2", modifiers: ["left_control", "right_command"] }] },
        3: { to: [{ key_code: "3", modifiers: ["left_control", "right_command"] }] },
        4: { to: [{ key_code: "4", modifiers: ["left_control", "right_command"] }] },
        5: { to: [{ key_code: "5", modifiers: ["left_control", "right_command"] }] },
        r: { to: [{ key_code: "b", modifiers: ["right_command"] }] },
        b: { to: [{ key_code: "r", modifiers: ["right_command"] }] },
}, whenApp("org.godotengine.godot", "Godot"));

// iTerm2: tmux, Claude Code, git and vim keys. All of them type into the
// terminal, so they are no use anywhere else. Sublayers are the "iterm"
// variant (utils.ts createHyperSubLayers): Hyper+G is Git here, Games elsewhere.
export const itermRules: KarabinerRules[] = createHyperSubLayers({
        // 0-4 = tmux window with that number (Ctrl+B, then the digit)
        ...Object.fromEntries([..."01234"].map((n) => [n, {
                description: `Tmux: window ${n}`,
                icon: { symbol: `${n}.square` },
                to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: n }],
        }])),

        // k = Claude commands
        k: {
                icon: { symbol: "sparkles" },
                r: {
                        description: "Claude: /resume",
                        to: [
                                {
                                        shell_command: `osascript -e 'tell application "System Events" to keystroke "/resume"' && osascript -e 'tell application "System Events" to key code 36' && osascript -e 'tell application "System Events" to key code 36'`,
                                },
                        ],
                },
                i: claudeCmd("/init"),
                c: claudeCmd("/clear"),
                h: claudeCmd("/help"),
                b: claudeCmd("/bug"),
                p: claudeCmd("/plan"),
                x: claudeCmd("exit"),
                o: claudeCmd("claude"),
                m: { description: "Shift+Tab", to: [{ key_code: "tab", modifiers: ["left_shift"] }] },
        },

        // g = "Git" commands
        g: {
                icon: { symbol: "arrow.triangle.branch" },
                s: { description: "Git: status", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git status" & return'` }] },
                a: { description: "Git: add all", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git add ." & return'` }] },
                c: { description: "Git: commit", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git commit -m \\\"\\\"" ' && osascript -e 'tell application "System Events" to key code 123'` }] },
                p: { description: "Git: push", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git push" & return'` }] },
                l: { description: "Git: log", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git log --oneline" & return'` }] },
                d: { description: "Git: diff", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git diff" & return'` }] },
                b: { description: "Git: branch", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git branch" & return'` }] },
                u: { description: "Git: pull", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git pull" & return'` }] },
                z: { description: "Git: stash", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git stash" & return'` }] },
                r: { description: "Git: stash pop", to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "git stash pop" & return'` }] },
        },

        // b = tmux, after its prefix: hjkl are windows 0-3 (also on Hyper 0-4),
        // and a tap of Hyper+B alone is the prefix itself. Sessions are Hyper+F.
        b: {
                icon: { symbol: "terminal" },
                tap: { description: "Tmux prefix (Ctrl+B)", to: [{ key_code: "b", modifiers: ["left_control"] }] },
                h: { description: "Tmux: window 0", to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: "0" }] },
                j: { description: "Tmux: window 1", to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: "1" }] },
                k: { description: "Tmux: window 2", to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: "2" }] },
                l: { description: "Tmux: window 3", to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: "3" }] },
                n: { description: "Tmux: new window", to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: "c" }] },
                x: { description: "Tmux: kill window", to: [{ key_code: "b", modifiers: ["left_control"] }, { key_code: "7", modifiers: ["left_shift"] }] },
                hyphen: {
                        description: "Tmux: kill session",
                        to: [
                                { key_code: "b", modifiers: ["left_control"] },       // Ctrl+B (prefix)
                                { key_code: "semicolon", modifiers: ["left_shift"] }, // :
                                { key_code: "k" },
                                { key_code: "i" },
                                { key_code: "l" },
                                { key_code: "l" },
                                { key_code: "hyphen" },
                                { key_code: "s" },
                                { key_code: "e" },
                                { key_code: "s" },
                                { key_code: "s" },
                                { key_code: "i" },
                                { key_code: "o" },
                                { key_code: "n" },
                                { key_code: "return_or_enter" },
                        ],
                },
        },
        // v = movement (the same keys as everywhere else) plus vim commands
        v: {
                ...movement,
                u: { to: [{ key_code: "page_down" }] },
                i: { to: [{ key_code: "page_up" }] },
                // Vim commands
                semicolon: vimCmd("w"),  // save (remapped from w)
                q: vimCmd("q"),        // quit
                x: vimCmd("wq"),       // save & quit
                n: vimCmd("q!"),       // force quit (no save)
                e: vimCmd("e!"),       // reload / discard changes
                // Launch nvim in current directory
                o: {
                        description: "Launch nvim .",
                        to: [{ shell_command: `osascript -e 'tell application "System Events" to keystroke "nvim ." & return'` }],
                },
        },
}, whenITerm, "iterm");
