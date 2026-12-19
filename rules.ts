import fs from "fs";
import { profilesToConfig } from "./utils";
import { normalProfile } from "./profiles/normal";
import { check, notLoaded } from "./checks";

// One unified profile. "Modes" (Programming / Reading / Trivia) are now
// variable-based and gated inside this single profile, so switching between
// them is an instant variable flip instead of a slow profile reload.
const profiles = [normalProfile];

// Refuse to write a config with a dead or silently dropped binding (checks.ts).
const { errors, warnings } = check(normalProfile);
for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
        for (const e of errors) console.error(`error: ${e}`);
        console.error("karabiner.json not written.");
        process.exit(1);
}

const config = profilesToConfig(profiles);
const changed = !fs.existsSync("karabiner.json") || fs.readFileSync("karabiner.json", "utf8") !== config;
const wrote = new Date();
fs.writeFileSync("karabiner.json", config);

// A build Karabiner never loaded looks exactly like one it did (checks.ts).
if (changed) {
        const stale = notLoaded(wrote);
        if (stale) console.warn(`warning: ${stale}`);
}
