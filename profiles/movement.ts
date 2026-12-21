import { HyperKeySublayer } from "../utils";

// Hyper+V: "moVe", which isn't "m" because we want it on the left hand so
// that hjkl work like they do in vim. Shared by the Hyper layer (normal.ts)
// and iTerm's version of it, which adds vim commands (apps.ts).
export const movement: HyperKeySublayer = {
        hud: false, // held-and-repeated movement layer; no which-key wheel
        h: { to: [{ key_code: "left_arrow" }] },
        j: { to: [{ key_code: "down_arrow" }] },
        k: { to: [{ key_code: "up_arrow" }] },
        l: { to: [{ key_code: "right_arrow" }] },
        // Magicmove via homerow.app
        m: { to: [{ key_code: "f", modifiers: ["right_control"] }] },
        // Scroll mode via homerow.app
        s: { to: [{ key_code: "j", modifiers: ["right_control"] }] },
        d: { to: [{ key_code: "d", modifiers: ["right_shift", "right_command"] }] },
        w: { description: "Move word forward", to: [{ shell_command: `osascript -e 'tell application "System Events" to key code 124 using option down'` }] },
        b: { description: "Move word backward", to: [{ shell_command: `osascript -e 'tell application "System Events" to key code 123 using option down'` }] },
        close_bracket: { to: [{ key_code: "page_down" }] },
        open_bracket: { to: [{ key_code: "page_up" }] },
};
