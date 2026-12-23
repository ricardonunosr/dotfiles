#!/usr/bin/env bash
set -euo pipefail

MODE=copy
if [[ ${1:-} == --link ]]; then
  MODE=link
  shift
fi

if [[ ${1:-} == --help || ${1:-} == -h ]]; then
  printf 'Usage: bash install.sh [--link] [desktop-plugin-directory]\n'
  exit 0
fi
if (( $# > 1 )); then
  printf 'Expected at most one destination directory.\n' >&2
  exit 1
fi

SOURCE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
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
FILES=(plugin.toml init.js model.js icons/move-up.svg icons/move-down.svg)

for file in "${FILES[@]}"; do
  [[ -f "$SOURCE/$file" ]] || { printf 'Missing source: %s\n' "$file" >&2; exit 1; }
done
if [[ -e "$DESTINATION/plugin.toml" ]] && ! grep -Eq '^id[[:space:]]*=[[:space:]]*"personal-todo"[[:space:]]*$' "$DESTINATION/plugin.toml"; then
  printf 'Refusing to replace a different plugin at %s\n' "$DESTINATION" >&2
  exit 1
fi

if [[ $MODE == link ]]; then
  if [[ "$DESTINATION" -ef "$SOURCE" ]]; then
    printf 'Already linked to source: %s\n' "$DESTINATION"
    exit 0
  fi
  mkdir -p -- "$(dirname -- "$DESTINATION")"
  PARENT="$(cd -- "$(dirname -- "$DESTINATION")" && pwd -P)"
  case "$PARENT/$(basename -- "$DESTINATION")/" in
    "$SOURCE/"*) printf 'Cannot link inside the source directory.\n' >&2; exit 1 ;;
  esac
  BACKUP=""
  if [[ -e "$DESTINATION" || -L "$DESTINATION" ]]; then
    mkdir -p -- "$BACKUP_HOME"
    BACKUP="$(mktemp -d "$BACKUP_HOME/$(date +%Y%m%d-%H%M%S).XXXXXX")"
    mv -- "$DESTINATION" "$BACKUP/previous-install"
  fi
  if ! ln -s -- "$SOURCE" "$DESTINATION"; then
    if [[ -n "$BACKUP" ]]; then mv -- "$BACKUP/previous-install" "$DESTINATION"; fi
    printf 'Could not create the symlink; the previous installation was restored.\n' >&2
    exit 1
  fi
  printf 'Linked: %s -> %s\n' "$DESTINATION" "$SOURCE"
  if [[ -n "$BACKUP" ]]; then printf 'Previous installation: %s\n' "$BACKUP/previous-install"; fi
  printf 'Edits through either path now change the same files. Keep the repository in place.\n'
  printf 'Reload Personal To-do in Settings > Extensions > Plugins; task data is unchanged.\n'
  exit 0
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
    mkdir -p -- "$(dirname -- "$BACKUP/$file")"
    cp -p -- "$DESTINATION/$file" "$BACKUP/$file"
  fi
  mkdir -p -- "$(dirname -- "$DESTINATION/$file")"
  cp -- "$SOURCE/$file" "$DESTINATION/$file"
  printf 'Installed: %s\n' "$file"
done

printf '\nPersonal To-do: %s\n' "$DESTINATION"
if [[ -n "$BACKUP" ]]; then printf 'Previous runtime files: %s\n' "$BACKUP"; fi
printf 'Enable Personal To-do in Settings > Extensions > Plugins, or use its Reload action.\n'
printf 'Your task data and OpenCode configuration were not changed.\n'
