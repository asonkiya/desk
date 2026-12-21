-- Markdown, wherever it is opened. Files in after/ftplugin/ are the
-- per-filetype layer: nvim runs after/ftplugin/<filetype>.lua for every buffer
-- of that type, after init.lua and the plugins' own filetype settings, so what
-- is set here wins over both. Buffer-local only (vim.opt_local, vim.bo, maps
-- with `buffer = true`): anything global belongs in init.lua.
-- A project narrows it further with project.ft (lua/project.lua).

-- Prose: long lines wrap at a word, not mid-word, and keep their indent.
vim.opt_local.wrap = true
vim.opt_local.linebreak = true
vim.opt_local.breakindent = true
