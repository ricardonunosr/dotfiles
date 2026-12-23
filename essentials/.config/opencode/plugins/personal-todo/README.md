# Personal To-do for OpenCode Desktop

A portable, zero-build GUI plugin for OpenCode Desktop/Rune. The **To-do (N)**
sidebar action opens one personal checklist shared across projects, sessions,
servers, and desktop windows. It does not depend on a work account or any MCP.

## Features

- Add tasks with Enter or **Add**.
- Edit with the pencil, then **Save**/Enter or **Cancel**.
- Complete or reopen tasks with the checkbox.
- Filter by **All**, **Open**, or **Done**.
- Reorder with the **Up/Down** arrows beside each task; order is saved automatically.
  In Open/Done views, arrows move between visible tasks without moving hidden slots.
- Delete a task and **Undo** the last deletion.
- Keep a new-task draft while editing an existing task.
- Native sidebar alignment, compact typography, and theme-aware hover colors.
- Detect conflicting edits from other windows rather than silently overwriting them.

In a session, the list opens in a side panel; on Home, it opens in a dialog.
The command palette offers **Personal To-do: Open list**, and `/todos` opens it.

## Install on any machine

Clone this dotfiles repository, then run the installer for the machine running
the **Desktop app**. Node.js/npm are only needed for development tests, not use.

### Windows — PowerShell

From the root of the cloned dotfiles repository:

```powershell
& .\essentials\.config\opencode\plugins\personal-todo\install.ps1
```

The default destination is `%APPDATA%\rune-opencode\plugins\personal-todo`.
It uses your Windows user profile, not a hard-coded username.

If your execution policy disallows `.ps1` files, these built-in PowerShell
commands can perform a **first installation** without changing that policy:

```powershell
$source = (Resolve-Path .\essentials\.config\opencode\plugins\personal-todo).Path
$destination = Join-Path $env:APPDATA 'rune-opencode\plugins\personal-todo'
if (Test-Path -LiteralPath $destination) { throw 'Already installed; use the installer for a backed-up update.' }
New-Item -ItemType Directory -Force -Path $destination | Out-Null
'plugin.toml', 'init.js', 'model.js', 'icons/move-up.svg', 'icons/move-down.svg' | ForEach-Object {
    $target = Join-Path $destination $_
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    Copy-Item -LiteralPath (Join-Path $source $_) -Destination $target
}
```

When the repository is cloned inside WSL but Desktop runs on Windows, run this
from the repository root in WSL:

```bash
powershell.exe -NoProfile -File "$(wslpath -w "$PWD/essentials/.config/opencode/plugins/personal-todo/install.ps1")"
```

### macOS / Linux — Bash

From the repository root:

```bash
bash essentials/.config/opencode/plugins/personal-todo/install.sh
```

The installer copies the three JavaScript/manifest runtime files and two SVG icons into:

- macOS: `~/Library/Application Support/rune-opencode/plugins/personal-todo`
- Linux: `${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode/plugins/personal-todo`

### Custom location

For another Desktop discovery root or a release-specific directory:

```powershell
& .\essentials\.config\opencode\plugins\personal-todo\install.ps1 -Destination 'D:\my-desktop-data\plugins\personal-todo'
```

```bash
bash essentials/.config/opencode/plugins/personal-todo/install.sh "$HOME/custom-desktop-data/plugins/personal-todo"
```

Both installers are safe to rerun. They back up changed runtime files before
replacing them, preserve other files in the destination, and never touch your
task database, plugin consent, or OpenCode/MCP configuration. They refuse to
replace a manifest with a different plugin ID.

### Enable / update

Open **Settings → Extensions → Plugins**, find **Personal To-do**, and approve it.
After installing an update, use the plugin's **Reload** action. Changed code may
ask for approval again. The terminal UI and browser-only build do not load this
desktop plugin.

The repository's general `dev` bootstrap does not install this plugin; use the
installer above. A copied installation works even if the repository is moved later.

### Linked development on macOS / Linux / WSL

Use `--link` to make an installation or working folder point directly at this
directory in your dotfiles checkout:

```bash
# Link the Unix Desktop installation to the repository.
bash essentials/.config/opencode/plugins/personal-todo/install.sh --link

# Or replace a separate WSL working copy with a link to this repository.
bash essentials/.config/opencode/plugins/personal-todo/install.sh --link "$HOME/dev/opencode-personal-todo"
```

The previous directory is moved to a backup before the symlink is created.
Edits through either path immediately change the same repository files. Keep the
checkout in place, and use the plugin's **Reload** action to load new code. This
links source files, not task data, and does not automatically commit or push edits.

A Linux/WSL symlink is not a Windows-native symlink. Windows symbolic links to a
WSL checkout require the appropriate Windows privileges; the installer does not
elevate permissions or change system policy. When they are unavailable, keep the
Windows Desktop installation as a copy and rerun the installer after source edits.

## Privacy and persistence

This plugin requests **no privileged capabilities**, has no external runtime
dependencies, and exposes no tools to the agent. Task text is native plain text,
not executable HTML or Markdown. Nothing is sent to a model, cloud, or repository.

Tasks are saved by the Desktop app through `Store.Value("tasks", ...)`, using
plugin ID `personal-todo`. They survive restarts and are independent of project
and session. Keep this ID and store name unchanged when updating.

Storage is **local to the device**, not encrypted storage or cloud sync. Installing
on another computer brings the plugin, not your existing tasks. Your personal
tasks and desktop database are deliberately not included in dotfiles.

## Development

```bash
cd essentials/.config/opencode/plugins/personal-todo
npm test
```

Runtime files are `plugin.toml`, `init.js`, `model.js`, and the SVG files in `icons/`.
The plugin is CommonJS
JavaScript targeting GUI contract `1.15`, compatible with the 1.x API. Native
modules `@opencode/plugin` and `@opencode/ui` are provided by Desktop; do not
install similarly named npm packages for the runtime.

The tests cover task validation, editing conflicts, shared-window state, reloads,
sidebar geometry, and UI actions. Native interaction scripts are in `tests/`.
The lifecycle script's coordinate clicks target a 1280×800, scale-1 Home dialog.
Use an isolated `RUNE_DIRS_ROOT` for native tests; fixture runs use in-memory
storage. Disk-persistence tests require `--live --realtime --harness-writes
--no-local-server`, without `--fixture`.

The plugin has 33 passing automated tests, including reordering, filtered views,
cross-window state, copied installation, and bidirectional symlink installation.
Native Windows UI interactions, restart persistence, dark/light sidebar alignment,
and strict API type checking have also been checked. The PowerShell installer
passes a parser/syntax check. Windows script-file
execution is subject to the machine's execution policy; the first-install
commands above do not require changing it. macOS installation paths are provided
but have not been exercised on a Mac.

See the [official GUI plugin documentation](https://opencode.ai/docs/build/plugins/gui/).
