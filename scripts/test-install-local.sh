#!/bin/bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
installer="$ROOT/scripts/install-local.sh"
temp_root="${TMPDIR:-/tmp}"
temp="$(mktemp -d "${temp_root%/}/muda-install-test.XXXXXXXX")"
trap 'rm -rf -- "$temp"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cd "$temp"

assert() {
    if ! "$@"; then printf 'Falló la comprobación: %s\n' "$*" >&2; exit 1; fi
}

reject() {
    local expected="$1"
    shift
    local output
    if output="$("$@" 2>&1)"; then
        printf 'Se esperaba un error: %s\n' "$*" >&2
        exit 1
    fi
    printf '%s\n' "$output"
    assert test "${output#*"$expected"}" != "$output"
}

no_staging() (
    shopt -s nullglob
    local entries=("$1"/.muda-install.*)
    test "${#entries[@]}" -eq 0
)

mkdir old-macos old-swift rosetta
printf '#!/bin/bash\nprintf "13.6\\n"\n' > old-macos/sw_vers
printf '#!/bin/bash\nprintf "Apple Swift version 5.10\\n"\n' > old-swift/swift
printf '#!/bin/bash\nif [[ "$1" == -m ]]; then printf "x86_64\\n"; else exec /usr/bin/uname "$@"; fi\n' > rosetta/uname
chmod +x old-macos/sw_vers old-swift/swift rosetta/uname
reject 'macOS 14 o posterior' env PATH="$PWD/old-macos:$PATH" bash "$installer" --destination unsupported
reject 'Swift 6.0 o posterior' env PATH="$PWD/old-swift:$PATH" bash "$installer" --destination unsupported
reject 'terminal arm64 nativa' env PATH="$PWD/rosetta:$PATH" bash "$installer" --destination unsupported
assert test ! -e unsupported

destination='Pruebas de instalación/Apps'
app="$destination/Muda.app"
contents="$app/Contents"
resources="$contents/Resources"
plist="$contents/Info.plist"

# Force a signing failure after assembly: no app or staging should survive,
# and a retry into the same, originally nonexistent destination must succeed.
mkdir tools
printf '#!/bin/bash\nprintf "Fallo de firma simulado\\n" >&2\nexit 1\n' > tools/codesign
chmod +x tools/codesign
reject 'Fallo de firma simulado' env PATH="$PWD/tools:$PATH" bash "$installer" --destination "$destination"
assert test ! -e "$app"
assert no_staging "$destination"

bash "$installer" --destination "$destination"
assert no_staging "$destination"
assert codesign --verify --strict "$app"
signature="$(codesign -d --verbose=2 "$app" 2>&1)"
assert test "${signature#*Signature=adhoc}" != "$signature"
assert test "$(lipo -archs "$contents/MacOS/Muda")" = arm64
assert test "$(plutil -extract CFBundleIdentifier raw "$plist")" = com.micaelabahurlet.muda
assert test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = 0.1.1
assert test "$(plutil -extract LSMinimumSystemVersion raw "$plist")" = 14.0
assert cmp -s "$resources/AppIcon.icns" "$ROOT/Assets/AppIcon/AppIcon.icns"
localized_resources="$resources/Muda_MudaApp.bundle"
# SwiftPM emits flat or Contents/Resources bundles depending on the toolchain.
if [[ -d "$localized_resources/Contents/Resources" ]]; then
    localized_resources="$localized_resources/Contents/Resources"
fi
for language in en es; do
    assert plutil -lint "$localized_resources/$language.lproj/Localizable.strings"
done

inode="$(stat -f '%i' "$app")"
reject 'Mové esa app, archivo o enlace manualmente' bash "$installer" --destination "$destination"
assert test "$(stat -f '%i' "$app")" = "$inode"
assert codesign --verify --strict "$app"
assert no_staging "$destination"

mkdir -p existing-directory/Muda.app existing-file existing-link existing-dangling fake-home/Applications
printf 'original\n' > existing-directory/Muda.app/keep
printf 'original\n' > existing-file/Muda.app
ln -s "$temp/$app" existing-link/Muda.app
ln -s missing existing-dangling/Muda.app
ln -s missing fake-home/Applications/Muda.app
for collision in existing-directory existing-file existing-link existing-dangling; do
    reject 'Ya existe' bash "$installer" --destination "$collision"
    assert no_staging "$collision"
done
assert test "$(cat existing-directory/Muda.app/keep)" = original
assert test "$(cat existing-file/Muda.app)" = original
assert test "$(readlink existing-link/Muda.app)" = "$temp/$app"
assert test "$(readlink existing-dangling/Muda.app)" = missing
assert test ! -e existing-dangling/missing
reject 'Ya existe' env HOME="$temp/fake-home" bash "$installer"
assert test "$(readlink fake-home/Applications/Muda.app)" = missing
assert no_staging fake-home/Applications

ln -s /Applications system-applications
reject 'no escribe en /Applications' bash "$installer" --destination /Applications
reject 'no escribe en /Applications' bash "$installer" --destination system-applications/muda-source-test

# Test the atomic publish step itself, bypassing preflight to model a late
# collision. The staged directory and all destination entries must survive.
mkdir staged
printf 'staged\n' > staged/keep
for collision in existing-directory existing-file existing-link existing-dangling; do
    reject 'Ya existe' swift "$ROOT/scripts/publish-app.swift" "$temp/staged" "$temp/$collision/Muda.app"
    assert test -f staged/keep
done
assert test "$(cat existing-directory/Muda.app/keep)" = original
assert test ! -e existing-directory/Muda.app/staged
assert test "$(cat existing-file/Muda.app)" = original
assert test "$(readlink existing-link/Muda.app)" = "$temp/$app"
assert test "$(readlink existing-dangling/Muda.app)" = missing

printf 'Pruebas de instalación completadas.\n'
