#!/usr/bin/env bash
set -euo pipefail

if [[ ${1:-} == --help || ${1:-} == -h ]]; then
  printf 'Usage: bash install.sh [desktop-plugin-directory]\n'
  exit 0
fi
if (( $# > 1 )); then
  printf 'Expected at most one destination directory.\n' >&2
  exit 1
fi

SOURCE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
case "$(uname -s)" in
  Darwin)
    DATA_HOME="$HOME/Library/Application Support"
    BACKUP_HOME="$HOME/Library/Application Support/opencode-personal-todo/backups"
    ;;
  Linux)
    DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
    BACKUP_HOME="${XDG_STATE_HOME:-$HOME/.local/state}/opencode-personal-todo/backups"
    ;;
  *)
    printf 'Use install.ps1 for a Windows Desktop app.\n' >&2
    exit 1
    ;;
esac
DESTINATION="${1:-$DATA_HOME/rune-opencode/plugins/personal-todo}"
FILES=(plugin.toml init.js model.js)

for file in "${FILES[@]}"; do
  [[ -f "$SOURCE/$file" ]] || { printf 'Missing source: %s\n' "$file" >&2; exit 1; }
done
if [[ -e "$DESTINATION/plugin.toml" ]] && ! grep -Eq '^id[[:space:]]*=[[:space:]]*"personal-todo"[[:space:]]*$' "$DESTINATION/plugin.toml"; then
  printf 'Refusing to replace a different plugin at %s\n' "$DESTINATION" >&2
  exit 1
fi

mkdir -p -- "$DESTINATION"
BACKUP=""
for file in "${FILES[@]}"; do
  if [[ -f "$DESTINATION/$file" ]] && cmp -s -- "$SOURCE/$file" "$DESTINATION/$file"; then
    printf 'Unchanged: %s\n' "$file"
    continue
  fi
  if [[ -e "$DESTINATION/$file" || -L "$DESTINATION/$file" ]]; then
    [[ -f "$DESTINATION/$file" ]] || { printf 'Not a regular file: %s\n' "$DESTINATION/$file" >&2; exit 1; }
    if [[ -z "$BACKUP" ]]; then
      mkdir -p -- "$BACKUP_HOME"
      BACKUP="$(mktemp -d "$BACKUP_HOME/$(date +%Y%m%d-%H%M%S).XXXXXX")"
    fi
    cp -p -- "$DESTINATION/$file" "$BACKUP/$file"
  fi
  cp -- "$SOURCE/$file" "$DESTINATION/$file"
  printf 'Installed: %s\n' "$file"
done

printf '\nPersonal To-do: %s\n' "$DESTINATION"
if [[ -n "$BACKUP" ]]; then printf 'Previous runtime files: %s\n' "$BACKUP"; fi
printf 'Enable Personal To-do in Settings > Extensions > Plugins, or use its Reload action.\n'
printf 'Your task data and OpenCode configuration were not changed.\n'
