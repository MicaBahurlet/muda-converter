#!/bin/bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
source "$ROOT/scripts/package-app.sh"

APP_NAME="${APP_NAME:-Muda}"
case "$APP_NAME" in
    Pluma) BUNDLE_ID=com.micaelabahurlet.pluma ;;
    Muda) BUNDLE_ID=com.micaelabahurlet.muda ;;
    *) printf 'APP_NAME debe ser Pluma o Muda.\n' >&2; exit 1 ;;
esac
VERSION="${VERSION:-$SOURCE_VERSION}"
BUILD_NUMBER="${BUILD_NUMBER:-1}"
ICON_PATH="${ICON_PATH:-Assets/AppIcon/AppIcon.icns}"
OUTPUT_DIR="${OUTPUT_DIR:-dist}"

validate_package_inputs

mkdir -p -- "$OUTPUT_DIR"
OUTPUT_DIR="$(cd -- "$OUTPUT_DIR" && pwd)"
WORK_DIR="$(mktemp -d "$OUTPUT_DIR/.package.XXXXXXXX")"
trap 'rm -rf -- "$WORK_DIR"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

PAYLOAD="$WORK_DIR/payload"
DMG_NAME="$APP_NAME-$VERSION-arm64.dmg"

package_app "$PAYLOAD/$APP_NAME.app"
ln -s /Applications "$PAYLOAD/Applications"

hdiutil create -quiet -volname "$APP_NAME" -srcfolder "$PAYLOAD" -format UDZO "$WORK_DIR/$DMG_NAME"
hdiutil verify -quiet "$WORK_DIR/$DMG_NAME"
mv -f -- "$WORK_DIR/$DMG_NAME" "$OUTPUT_DIR/$DMG_NAME"
printf 'DMG: %s\n' "$OUTPUT_DIR/$DMG_NAME"
