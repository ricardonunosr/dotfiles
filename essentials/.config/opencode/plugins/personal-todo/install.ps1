[CmdletBinding()]
param(
    [string]$Destination
)

$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
$files = @('plugin.toml', 'init.js', 'model.js', 'icons/move-up.svg', 'icons/move-down.svg')

if (-not $Destination) {
    $appData = [Environment]::GetFolderPath('ApplicationData')
    if (-not $appData) { throw 'Could not locate Windows ApplicationData.' }
    $Destination = Join-Path $appData 'rune-opencode\plugins\personal-todo'
}
$Destination = [System.IO.Path]::GetFullPath($Destination)

foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath (Join-Path $source $file) -PathType Leaf)) {
        throw "Missing source: $file"
    }
}
$manifest = Join-Path $Destination 'plugin.toml'
if (Test-Path -LiteralPath $manifest) {
    if ((Get-Content -LiteralPath $manifest -Raw) -notmatch '(?m)^id\s*=\s*"personal-todo"\s*$') {
        throw "Refusing to replace a different plugin at $Destination"
    }
}

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$backup = $null
foreach ($file in $files) {
    $from = Join-Path $source $file
    $to = Join-Path $Destination $file
    if (Test-Path -LiteralPath $to) {
        if (-not (Test-Path -LiteralPath $to -PathType Leaf)) {
            throw "Not a regular file: $to"
        }
        if ((Get-FileHash -LiteralPath $from -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath $to -Algorithm SHA256).Hash) {
            Write-Output "Unchanged: $file"
            continue
        }
        if (-not $backup) {
            $localData = [Environment]::GetFolderPath('LocalApplicationData')
            if (-not $localData) { throw 'Could not locate Windows LocalApplicationData for backups.' }
            $stamp = (Get-Date -Format 'yyyyMMdd-HHmmssfff') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
            $backup = Join-Path $localData "opencode-personal-todo\backups\$stamp"
            New-Item -ItemType Directory -Path $backup | Out-Null
        }
        $backupFile = Join-Path $backup $file
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $backupFile) | Out-Null
        Copy-Item -LiteralPath $to -Destination $backupFile
    }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
    Copy-Item -LiteralPath $from -Destination $to -Force
    Write-Output "Installed: $file"
}

Write-Output "`nPersonal To-do: $Destination"
if ($backup) { Write-Output "Previous runtime files: $backup" }
Write-Output 'Enable Personal To-do in Settings > Extensions > Plugins, or use its Reload action.'
Write-Output 'Your task data and OpenCode configuration were not changed.'
