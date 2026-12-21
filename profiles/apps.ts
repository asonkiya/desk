import { KarabinerRules } from "../types";
import { createHyperSubLayers, app, claudeCmd, vimCmd, cmdSublayer, whenMode } from "../utils";

// Programming mode: active while the `programming` variable is 1.
// Gated Hyper sublayers that replace the Normal-mode ones (git, Claude, tmux,
// vim commands, Godot). Assembled into the single unified profile in normal.ts.
export const programmingRules: KarabinerRules[] = createHyperSubLayers({
        // Godot workspace switching (Ctrl+Cmd+1-5) when Godot is focused
        1: { to: [{ key_code: "1", modifiers: ["left_control", "right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        2: { to: [{ key_code: "2", modifiers: ["left_control", "right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        3: { to: [{ key_code: "3", modifiers: ["left_control", "right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        4: { to: [{ key_code: "4", modifiers: ["left_control", "right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        5: { to: [{ key_code: "5", modifiers: ["left_control", "right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        r: { to: [{ key_code: "b", modifiers: ["right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        b: { to: [{ key_code: "r", modifiers: ["right_command"] }], conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^org\\.godotengine\\.godot$"] }] },
        // y/p = copy/paste (vim-style)
        y: { description: "Copy (Cmd+C)", to: [{ key_code: "c", modifiers: ["right_command"] }] },
        p: { description: "Paste (Cmd+V)", to: [{ key_code: "v", modifiers: ["right_command"] }] },

        // c = Cmd + key passthrough
        c: { icon: { symbol: "command" }, ...cmdSublayer("c") },

        // k = Claude commands (moved off l so the global lookup sublayer works
        // in Programming mode too)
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

        // o = "Open" apps
        o: {
                t: app("iTerm"),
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

        // s = "Session" tmux window switching (hjkl -> windows 1-4)
        // Sends Ctrl+B (prefix) then the window number
        s: {
                icon: { symbol: "terminal" },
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
        v: {
                hud: false, // movement layer (same as Normal's) — no which-key wheel
                h: { to: [{ key_code: "left_arrow" }] },
                j: { to: [{ key_code: "down_arrow" }] },
                k: { to: [{ key_code: "up_arrow" }] },
                l: { to: [{ key_code: "right_arrow" }] },
                // Magicmove via homerow.app
                m: { to: [{ key_code: "f", modifiers: ["right_control"] }] },
                // Scroll mode via homerow.app
                s: { to: [{ key_code: "j", modifiers: ["right_control"] }] },
                d: { to: [{ key_code: "d", modifiers: ["right_shift", "right_command"] }] },
                u: { to: [{ key_code: "page_down" }] },
                i: { to: [{ key_code: "page_up" }] },
                // Word movement
                w: { description: "Move word forward", to: [{ shell_command: `osascript -e 'tell application "System Events" to key code 124 using option down'` }] },
                b: { description: "Move word backward", to: [{ shell_command: `osascript -e 'tell application "System Events" to key code 123 using option down'` }] },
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
}, whenMode("programming"));
