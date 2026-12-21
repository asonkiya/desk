-- activity.lua
-- Local activity log: what was in front, and when. One line each time the
-- frontmost app or its window title changes, plus markers for going idle and
-- for Hammerspoon stopping, appended to
--   ~/Library/Application Support/desk/activity.tsv
-- as  time <tab> event <tab> bundle id <tab> app <tab> mode <tab> title.
-- `yarn activity` (activity.ts) turns it into time per app, focus stretches
-- and breaks. Nothing leaves this Mac; titles are logged as they are.
--
-- Events:
--   focus  this app + title is now in front (a span that runs to the next line)
--   idle   no input since this time (stamped when the input stopped, not when
--          it was noticed), or the screen locked / slept
--   stop   Hammerspoon is reloading or quitting
--   start  Hammerspoon came up: whatever span was open ends at the line before
--
-- Private windows are never logged. A window whose title carries a browser's
-- private marker (PRIVATE), or any phrase listed in the local file
--   ~/Library/Application Support/desk/private.txt   (one per line, any case)
-- writes one `idle` line and nothing more until something else is in front:
-- the time stops counting and not the title, the app, or the fact that it was
-- a private window reaches the file. The list is local because what belongs
-- on it is personal; it is re-read when it changes.
--
-- Polled rather than event-driven: a tab change is only a title change, which
-- no app watcher reports, and one poll covers apps, windows and tabs alike.

local POLL = 2          -- seconds between looks
local IDLE = 180        -- seconds without input before the time counts as idle
local DIR = os.getenv("HOME") .. "/Library/Application Support/desk"
local PATH = DIR .. "/activity.tsv"
local PRIVATE_FILE = DIR .. "/private.txt"
-- What browsers put in a private window's title (Firefox and Zen, Chrome and
-- its relatives, Edge). Safari marks nothing: list a phrase in PRIVATE_FILE.
local PRIVATE = { "private browsing", "(incognito)", "inprivate" }

_G.activity = _G.activity or {}
local state = { key = nil, idle = false, away = false }

local function mode()
    for _, m in ipairs({ "reading", "trivia" }) do
        if hs.fs.attributes("/tmp/karabiner_mode_" .. m) then return m end
    end
    return "normal"
end

local function clean(s) return (tostring(s or ""):gsub("[\t\r\n]+", " ")) end

local function write(event, at, bundle, app, title)
    local f = io.open(PATH, "a")
    if not f then return end
    f:write(table.concat({
        os.date("%Y-%m-%dT%H:%M:%S%z", at or os.time()), event,
        bundle or "", clean(app), mode(), clean(title),
    }, "\t"), "\n")
    f:close()
end

-- Something is holding the display awake (video playing, a call): sitting
-- still in front of it is watching, not being away.
local function displayHeld()
    local held = hs.caffeinate.currentAssertions()
    for _, assertions in pairs(held or {}) do
        for _, a in ipairs(assertions) do
            local t = a.AssertionTrueType or a.AssertType
            if t == "PreventUserIdleDisplaySleep" or t == "NoDisplaySleepAssertion" then return true end
        end
    end
    return false
end

-- Phrases from PRIVATE_FILE, lower-cased, reloaded when the file changes.
local listed, listedAt = {}, nil
local function privatePhrases()
    local changed = hs.fs.attributes(PRIVATE_FILE, "modification")
    if changed ~= listedAt then
        listed, listedAt = {}, changed
        local f = changed and io.open(PRIVATE_FILE)
        if f then
            for line in f:lines() do
                local phrase = line:match("^%s*(.-)%s*$"):lower()
                if phrase ~= "" and phrase:sub(1, 1) ~= "#" then listed[#listed + 1] = phrase end
            end
            f:close()
        end
    end
    return listed
end

local function isPrivate(title)
    local t = title:lower()
    for _, phrase in ipairs(PRIVATE) do
        if t:find(phrase, 1, true) then return true end
    end
    for _, phrase in ipairs(privatePhrases()) do
        if t:find(phrase, 1, true) then return true end
    end
    return false
end

local function goIdle(at)
    if state.idle then return end
    state.idle, state.key = true, nil
    write("idle", at)
end

local function look()
    if state.away then return end
    local idleFor = hs.host.idleTime()
    if idleFor >= IDLE and not displayHeld() then
        goIdle(os.time() - math.floor(idleFor))
        return
    end
    local app = hs.application.frontmostApplication()
    if not app then return end
    local win = app:focusedWindow()
    local bundle, title = app:bundleID() or "", win and win:title() or ""
    if isPrivate(title) then
        goIdle()   -- one idle line for the whole stay; see the top of the file
        return
    end
    state.idle = false
    local key = bundle .. "\t" .. title
    if key == state.key then return end
    state.key = key
    write("focus", nil, bundle, app:name(), title)
end

hs.fs.mkdir(DIR)
write("start")

if _G.activity.timer then _G.activity.timer:stop() end
_G.activity.timer = hs.timer.doEvery(POLL, look)

-- Lock, display sleep and system sleep end the span at once; the poll would
-- otherwise keep it open across the whole time away.
if _G.activity.power then _G.activity.power:stop() end
_G.activity.power = hs.caffeinate.watcher.new(function(event)
    local w = hs.caffeinate.watcher
    if event == w.screensDidLock or event == w.screensDidSleep or event == w.systemWillSleep then
        state.away = true
        goIdle()
    elseif event == w.screensDidUnlock or event == w.screensDidWake or event == w.systemDidWake then
        state.away = false
    end
end)
_G.activity.power:start()

-- Chain onto any shutdown hook already set rather than replacing it.
local previous = hs.shutdownCallback
hs.shutdownCallback = function()
    write("stop")
    if previous then previous() end
end
