#!/bin/bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/package-app.sh"

usage() {
    printf 'Uso / Usage: bash scripts/install-local.sh [--destination <dir>]\n'
    printf 'Destino predeterminado / Default destination: ~/Applications\n'
}

case "$#" in
    0) requested_destination="${HOME:?HOME no está definido}/Applications" ;;
    1)
        if [[ "$1" == --help || "$1" == -h ]]; then usage; exit 0; fi
        usage >&2; exit 2
        ;;
    2)
        if [[ "$1" != --destination || -z "$2" ]]; then usage >&2; exit 2; fi
        requested_destination="$2"
        ;;
    *) usage >&2; exit 2 ;;
esac

require_toolchain() {
    local macos_version swift_version
    [[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] \
        || die 'La instalación requiere macOS en Apple Silicon, en una terminal arm64 nativa (sin Rosetta).'
    macos_version="$(sw_vers -productVersion)"
    [[ "$macos_version" =~ ^([0-9]+)(\.|$) && "${BASH_REMATCH[1]}" -ge 14 ]] \
        || die 'La instalación requiere macOS 14 o posterior.'
    swift_version="$(swift --version 2>&1)" \
        || die 'No se pudo ejecutar Swift. Instalá o actualizá las Xcode Command Line Tools.'
    [[ "$swift_version" =~ Swift[[:space:]]version[[:space:]]([0-9]+)\. && "${BASH_REMATCH[1]}" -ge 6 ]] \
        || die 'La instalación requiere Swift 6.0 o posterior.'
}

# Resolve existing components (including symlinks) before creating any missing
# ones. Check ancestors by file identity as well, to catch macOS firmlinks and
# case-insensitive spellings of the system-wide Applications directory.
resolve_destination() {
    local rest="$1" part next physical ancestor resolved=''
    [[ "$rest" == /* ]] || rest="$PWD/$rest"
    while [[ -n "$rest" ]]; do
        part="${rest%%/*}"
        if [[ "$rest" == */* ]]; then rest="${rest#*/}"; else rest=''; fi
        case "$part" in
            ''|.) continue ;;
            ..) resolved="${resolved%/*}"; continue ;;
        esac
        next="$resolved/$part"
        if [[ -d "$next" ]]; then
            physical="$(cd -P -- "$next" && printf '%s/.' "$PWD")" \
                || die "No se pudo acceder al destino: $next"
            resolved="${physical%/.}"
            resolved="${resolved%/}"
        elif [[ -e "$next" || -L "$next" ]]; then
            die "El destino no es un directorio accesible: $next"
        else
            resolved="$next"
        fi
    done
    DESTINATION="${resolved:-/}"
    ancestor="$DESTINATION"
    while [[ -n "$ancestor" && "$ancestor" != / ]]; do
        if [[ "$ancestor" == /Applications || "$ancestor" -ef /Applications \
            || "$ancestor" == /System/Applications || "$ancestor" -ef /System/Applications ]]; then
            die 'Elegí un destino de usuario. El instalador no escribe en /Applications ni en /System/Applications.'
        fi
        ancestor="${ancestor%/*}"
    done
}

APP_NAME=Muda
BUNDLE_ID=com.micaelabahurlet.muda
VERSION="$SOURCE_VERSION"
BUILD_NUMBER=1
ICON_PATH="$ROOT/Assets/AppIcon/AppIcon.icns"

resolve_destination "$requested_destination"
target="${DESTINATION%/}/$APP_NAME.app"
if [[ -e "$target" || -L "$target" ]]; then
    die "Ya existe $target. Mové esa app, archivo o enlace manualmente antes de volver a instalar."
fi

require_toolchain
cd "$ROOT"
validate_package_inputs

mkdir -p -- "$DESTINATION"
# Stage on the destination volume so publication is a single atomic rename.
WORK_DIR="$(mktemp -d "${DESTINATION%/}/.muda-install.XXXXXXXX")"
trap 'rm -rf -- "$WORK_DIR"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

staged_app="$WORK_DIR/$APP_NAME.app"
package_app "$staged_app"
swift "$ROOT/scripts/publish-app.swift" "$staged_app" "$target"
printf 'Muda %s: %s\n' "$VERSION" "$target"
