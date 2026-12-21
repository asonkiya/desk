-- Per-project nvim, under one set of rules.
--
-- init.lua is the source of truth: options, leader, plugins and every global
-- key are decided there. A project may add to that with a `.nvim.lua` at its
-- root, found upward from the directory nvim was started in and run once at
-- startup, after a one-time trust prompt (`vim.secure.read`: asked again
-- whenever something other than this nvim changes the file).
--
-- What a project file gets:
--   project.map(key, rhs, desc)   a key under PREFIX, and nowhere else
--   project.override(lhs, rhs, desc)   take over a global key, on the record
--   project.ft(filetype, fn)      settings for one filetype, in this project's files
--   project.use(plugin)           switch on a plugin init.lua declares as optional
--   project.root                  the project's directory
-- plus buffer-local maps, user commands, autocmds and window layouts as usual.
--
-- What it does not get: a global key outside PREFIX it adds is removed, one it
-- changes without saying so is put back, and the options in PROTECTED are
-- restored; each with a warning. An error in the file is reported and the
-- editor carries on.
--
-- Shadowing, from widest to narrowest; the narrower one wins:
--   init.lua                          every buffer
--   after/ftplugin/<filetype>.lua     every buffer of that filetype
--   project.override / project.ft     this project (and that filetype in it)
-- A project may give a global key another action here (format with this
-- repo's tool on <leader>f), but only by calling project.override, which
-- needs a description and is listed by :Project. So a key never changes
-- meaning by accident, and what a project changed is one command away.
--
-- VERBS are the keys that mean the same thing in every project, so they can be
-- pressed without looking: `,r` runs whatever "run" is here. A project gives
-- the verb its action; it cannot give the key another meaning.
--
-- `.nvim.lua` is ignored by git everywhere (desk's git/ignore, linked to
-- ~/.config/git/ignore); `git add -f .nvim.lua` in a repo that wants to share one.
local M = {}

M.PREFIX = ','
M.FILE = '.nvim.lua'
M.VERBS = { r = 'Run', t = 'Test', b = 'Build', n = 'Next', o = 'Open' }
M.PROTECTED = { 'clipboard', 'timeoutlen', 'mouse' }
M.root = nil -- set while a project is loaded
M.file = nil

local keys = {} -- key -> label, in the order they were mapped
local order = {}
local overrides = {} -- mode .. '\0' .. lhsraw -> { mode, lhs, desc }, as declared
local overridden = {}
local GUARDED_MODES = { 'n', 'x', 'o', 'i' }

local function warn(msg)
  vim.schedule(function()
    vim.notify('project: ' .. msg, vim.log.levels.WARN)
  end)
end

--- Map PREFIX..key. `desc` is required unless `key` is a verb; a verb's label
--- always starts with its name ("Run: cargo check"). A key can be mapped once.
function M.map(key, rhs, desc, opts)
  opts = opts or {}
  local verb = M.VERBS[key]
  local label = verb and (desc and (verb .. ': ' .. desc) or verb) or desc
  if keys[key] then
    warn(('%s%s is already "%s"'):format(M.PREFIX, key, keys[key]))
    return false
  end
  if not label then
    warn(('%s%s needs a description'):format(M.PREFIX, key))
    return false
  end
  keys[key] = label
  order[#order + 1] = key
  vim.keymap.set(opts.mode or 'n', M.PREFIX .. key, rhs, { desc = label, silent = opts.silent ~= false, expr = opts.expr })
  return true
end

--- Give a global key (one init.lua or a plugin already maps) another action in
--- this project. `desc` is required. A key that is not mapped yet is not an
--- override: put it under PREFIX with project.map.
function M.override(lhs, rhs, desc, opts)
  opts = opts or {}
  local mode = opts.mode or 'n'
  if not desc then
    warn(('override of %s needs a description'):format(lhs))
    return false
  end
  if vim.fn.maparg(lhs, mode) == '' then
    warn(('%s is not a global key, so there is nothing to override (use project.map)'):format(lhs))
    return false
  end
  local function set()
    vim.keymap.set(mode, lhs, rhs, { desc = desc .. ' (project)', silent = opts.silent ~= false, expr = opts.expr })
  end
  set()
  local id = mode .. '\0' .. vim.fn.maparg(lhs, mode, false, true).lhsraw
  if not overrides[id] then
    overridden[#overridden + 1] = id
  end
  overrides[id] = { mode = mode, lhs = lhs, desc = desc, set = set }
  return true
end

-- A plugin that loads later maps its keys then, over an override of one of
-- them: put the overrides back each time one does.
vim.api.nvim_create_autocmd('User', {
  group = vim.api.nvim_create_augroup('project-overrides', { clear = true }),
  pattern = 'LazyLoad',
  callback = function()
    vim.schedule(function()
      for _, o in pairs(overrides) do
        o.set()
      end
    end)
  end,
})

--- Run `fn(buf)` for every buffer of `filetype` whose file is in this project:
--- the place for `vim.bo[buf]` / `vim.opt_local` settings and buffer-local maps
--- that only make sense here. Runs after after/ftplugin, so it wins.
function M.ft(filetype, fn)
  local root = M.root
  vim.api.nvim_create_autocmd('FileType', {
    group = vim.api.nvim_create_augroup('project-ft', { clear = false }),
    pattern = filetype,
    callback = function(ev)
      local name = vim.api.nvim_buf_get_name(ev.buf)
      if name == '' or (root and vim.startswith(name, root .. '/')) then
        vim.schedule(function()
          if vim.api.nvim_buf_is_valid(ev.buf) then
            vim.api.nvim_buf_call(ev.buf, function()
              fn(ev.buf)
            end)
          end
        end)
      end
    end,
  })
end

--- Load a plugin that init.lua's lazy spec declares (normally `lazy = true`).
--- Projects do not add plugins; they turn on ones the main config knows.
function M.use(name)
  local ok, config = pcall(require, 'lazy.core.config')
  if not ok or not config.plugins[name] then
    warn(('"%s" is not a plugin init.lua declares'):format(name))
    return false
  end
  require('lazy').load { plugins = { name } }
  return true
end

local function snapshot()
  local maps = {}
  for _, mode in ipairs(GUARDED_MODES) do
    for _, m in ipairs(vim.api.nvim_get_keymap(mode)) do
      maps[mode .. '\0' .. m.lhsraw] = vim.fn.maparg(m.lhs, mode, false, true)
    end
  end
  local opts = {}
  for _, o in ipairs(M.PROTECTED) do
    opts[o] = vim.o[o]
  end
  return { maps = maps, opts = opts, leader = vim.g.mapleader, localleader = vim.g.maplocalleader }
end

local function same(a, b)
  return a.rhs == b.rhs and a.callback == b.callback and a.sid == b.sid and a.lnum == b.lnum
end

-- Undo whatever the project file did outside its lane.
local function enforce(before)
  for _, mode in ipairs(GUARDED_MODES) do
    for _, m in ipairs(vim.api.nvim_get_keymap(mode)) do
      local old = before.maps[mode .. '\0' .. m.lhsraw]
      if m.lhsraw:sub(1, #M.PREFIX) ~= M.PREFIX and not overrides[mode .. '\0' .. m.lhsraw] then
        if not old then
          pcall(vim.keymap.del, mode, m.lhs)
          warn(('removed global %s-mode key %s (use project.map)'):format(mode, m.lhs))
        elseif not same(old, vim.fn.maparg(m.lhs, mode, false, true)) then
          vim.fn.mapset(mode, false, old)
          warn(('put back %s-mode key %s (project.override to change it on purpose)'):format(mode, m.lhs))
        end
      end
    end
  end
  for o, v in pairs(before.opts) do
    if vim.o[o] ~= v then
      vim.o[o] = v
      warn(("put back '%s'"):format(o))
    end
  end
  if vim.g.mapleader ~= before.leader or vim.g.maplocalleader ~= before.localleader then
    vim.g.mapleader, vim.g.maplocalleader = before.leader, before.localleader
    warn 'put back the leader keys'
  end
end

--- Find and run the project file. Called once, at the end of init.lua.
function M.load()
  local found = vim.fs.find(M.FILE, { upward = true, path = vim.fn.getcwd(), type = 'file', stop = vim.env.HOME })[1]
  if not found then
    return
  end
  local src = vim.secure.read(found) -- nil when the file is not trusted
  if type(src) ~= 'string' then
    return
  end
  local chunk, err = load(src, '@' .. found)
  if not chunk then
    warn(err)
    return
  end
  M.root, M.file = vim.fs.dirname(found), found
  local before = snapshot()
  local ok, e = xpcall(chunk, debug.traceback)
  if not ok then
    warn(e)
  end
  enforce(before)
  pcall(function()
    require('which-key').add { { M.PREFIX, group = 'Project: ' .. vim.fs.basename(M.root) } }
  end)
end

local TEMPLATE = [[
-- Project keys for %s. Run by ~/.config/nvim/lua/project.lua at startup.
-- Keys go through project.map and land under `%s`; %s
-- mean the same in every project. Ignored by git (`git add -f` to share it).
local project = require 'project'

-- project.map('r', '<cmd>!make run<cr>', 'make run')
-- project.map('t', '<cmd>!make test<cr>')
]]

vim.api.nvim_create_user_command('Project', function()
  if not M.file then
    return vim.notify('project: no ' .. M.FILE .. ' above ' .. vim.fn.getcwd())
  end
  local lines = { M.file }
  for _, k in ipairs(order) do
    lines[#lines + 1] = ('  %s%s  %s'):format(M.PREFIX, k, keys[k])
  end
  for _, id in ipairs(overridden) do
    local o = overrides[id]
    lines[#lines + 1] = ('  %s  %s  (overrides the global %s-mode key)'):format(o.lhs, o.desc, o.mode)
  end
  vim.notify(table.concat(lines, '\n'))
end, { desc = "This project's file and keys" })

vim.api.nvim_create_user_command('ProjectEdit', function()
  local path = M.file or (vim.fn.getcwd() .. '/' .. M.FILE)
  vim.cmd.edit(vim.fn.fnameescape(path))
  if vim.fn.filereadable(path) == 0 and vim.api.nvim_buf_line_count(0) == 1 then
    local verbs = {}
    for _, k in ipairs { 'r', 't', 'b', 'n', 'o' } do
      verbs[#verbs + 1] = ('%s %s'):format(k, M.VERBS[k])
    end
    local text = TEMPLATE:format(vim.fs.basename(vim.fn.getcwd()), M.PREFIX, table.concat(verbs, ', '))
    vim.api.nvim_buf_set_lines(0, 0, -1, false, vim.split(text, '\n', { trimempty = true }))
  end
end, { desc = "Edit this project's " .. M.FILE .. ' (created here if there is none)' })

-- A project file saved from this nvim stays trusted: the prompt is for changes
-- made by anything else.
vim.api.nvim_create_autocmd('BufWritePost', {
  group = vim.api.nvim_create_augroup('project-trust', { clear = true }),
  pattern = M.FILE,
  callback = function(ev)
    pcall(vim.secure.trust, { action = 'allow', bufnr = ev.buf })
  end,
})

return M
