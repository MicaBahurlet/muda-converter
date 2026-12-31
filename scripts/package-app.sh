# Shared macOS app assembly. Source from Bash entry points; do not run directly.
SOURCE_VERSION=0.1.1

die() { printf '%s\n' "$*" >&2; exit 1; }

validate_package_inputs() {
    [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die 'VERSION debe tener el formato X.Y.Z.'
    [[ "$BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]] || die 'BUILD_NUMBER debe ser un entero positivo.'
    [[ -f "$ICON_PATH" && -s "$ICON_PATH" ]] || die "No se encontró el ícono .icns: $ICON_PATH"
    [[ "$(uname -s)" == Darwin ]] || die 'El empaquetado requiere macOS.'
    [[ "$(sips -g format "$ICON_PATH" | awk '/format:/ {print $2}')" == icns ]] \
        || die "El ícono no es un archivo ICNS válido: $ICON_PATH"
}

package_app() {
    local app="$1"
    local resource_bundle="${APP_NAME}_${APP_NAME}App.bundle"
    local bin_dir contents="$app/Contents"
    local resources="$contents/Resources" plist="$contents/Info.plist"

    swift build --configuration release --arch arm64 --product "$APP_NAME"
    bin_dir="$(swift build --configuration release --arch arm64 --show-bin-path)"
    [[ -x "$bin_dir/$APP_NAME" ]] || die "No se encontró el ejecutable $APP_NAME."
    [[ "$(lipo -archs "$bin_dir/$APP_NAME")" == arm64 ]] || die 'El ejecutable debe ser arm64.'
    [[ -d "$bin_dir/$resource_bundle" ]] || die "No se encontró $resource_bundle."

    mkdir -p "$contents/MacOS" "$resources"
    install -m 755 "$bin_dir/$APP_NAME" "$contents/MacOS/$APP_NAME"
    install -m 644 "$ICON_PATH" "$resources/AppIcon.icns"
    ditto "$bin_dir/$resource_bundle" "$resources/$resource_bundle"

    plutil -create xml1 "$plist"
    plutil -insert CFBundleDevelopmentRegion -string en "$plist"
    plutil -insert CFBundleLocalizations -json '["en","es"]' "$plist"
    plutil -insert CFBundleExecutable -string "$APP_NAME" "$plist"
    plutil -insert CFBundleIconFile -string AppIcon.icns "$plist"
    plutil -insert CFBundleIdentifier -string "$BUNDLE_ID" "$plist"
    plutil -insert CFBundleInfoDictionaryVersion -string 6.0 "$plist"
    plutil -insert CFBundleName -string "$APP_NAME" "$plist"
    plutil -insert CFBundlePackageType -string APPL "$plist"
    plutil -insert CFBundleShortVersionString -string "$VERSION" "$plist"
    plutil -insert CFBundleVersion -string "$BUILD_NUMBER" "$plist"
    plutil -insert LSMinimumSystemVersion -string 14.0 "$plist"
    plutil -lint "$plist"

    codesign --force --sign - "$app"
    codesign --verify --strict "$app"
}
