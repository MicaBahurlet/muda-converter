# Muda

[Español](README.md)

Muda converts images, PDFs, and simple documents on your Mac. Conversion needs no account, third-party dependencies, or internet connection.

Made by [Micaela Bahurlet](https://micaela-bahurlet.vercel.app/).

## Install from source

Muda 0.1.1 requires macOS 14 or later, an Apple Silicon Mac, and a native `arm64` terminal (no Rosetta). Install or update the Xcode Command Line Tools to get Swift 6.0 or later; the full Xcode app is not required. Check with `uname -m` and `swift --version`.

Download and unpack the source for tag `v0.1.1`, or clone this repository and check out that tag. From the source directory, run:

```sh
bash scripts/install-local.sh
```

The script builds and verifies a locally ad hoc signed app with its icon and both localizations. It installs `~/Applications/Muda.app`, ready to open from Finder. It does not need `sudo`, mount a DMG, write to `/Applications`, or change Gatekeeper or quarantine settings.

If `Muda.app` already exists at the destination, the installer leaves it alone, including if it is a file or a broken symlink. Move the app, file, or symlink out of the destination directory manually and run the command again. There is no force-replace option.

To try an installation or use a different user directory:

```sh
destination="$(mktemp -d)"
bash scripts/install-local.sh --destination "$destination"
```

Pass a directory to `--destination`, not a path to `Muda.app`. Relative paths are resolved from the directory where you run the script.

## Use and supported formats

Drag files into the window or select them with the file picker. Muda offers the output formats shared by the whole batch. Pick a format and convert; the results include a button to reveal the files in Finder.

- **Images:** PNG, JPG/JPEG, HEIC, TIFF/TIF, and WebP → PNG, JPG, HEIC, or PDF. Use “Combine images into one PDF” to create a PDF in the selection order shown in Muda.
- **PDF:** → PNG or JPG, one file per page at 144 dpi. Page crop and orientation are retained. No text extraction or OCR.
- **Simple documents:** DOCX, RTF, TXT, and HTML/HTM → PDF with selectable text, DOCX, RTF, or UTF-8 TXT. TXT input supports UTF-8 and UTF-16/32 with a BOM. Text PDFs use A4 pages with fixed margins.

Originals are untouched. Output goes next to the original with a `-muda` suffix; collisions get `-2`, `-3`, and so on. PDF pages get `-p001`, `-p002`, etc. Cancellation keeps completed files but never publishes a partial page set or an unfinished combined PDF. It may wait for a native operation to finish.

## Scope and privacy

- Muda applies image orientation and re-encodes pixels without copying metadata. PNG preserves transparency; JPG, HEIC, and image PDFs use a white background. Only the primary HEIC image or the first TIFF/WebP page or frame is converted. Animation is not retained.
- DOCX and RTF prioritize text and basic formatting. They do not retain complex Word layouts, headers, footers, advanced styles, images, or attachments. DOCX tables are simplified to text. HTML is read as content with basic structure (headings, paragraphs, lists, emphasis), not displayed as a webpage. Images, fonts, CSS, scripts, links, and other resources are not loaded, even from the local Mac.
- Protected PDFs or DOCX files need an unlocked copy. Files the native reader cannot open are reported as invalid. Image and rasterized-page sizes are capped at 40 megapixels or 20,000 pixels per side. Document content is capped at 16 MiB and compressed DOCX files at 64 MiB.
- Conversion neither requests nor sends data over the network. The credit link only opens the portfolio when clicked.

## Development

```sh
swift build
swift run Muda
swift test --disable-xctest
bash scripts/test-install-local.sh
```

`Sources/App` contains the SwiftUI app (`MudaApp` target, `Muda` product). `Sources/Core` contains `MudaCore`, and `Tests/CoreTests` covers it using Swift Testing and synthetic fixtures. The HTML privacy test uses a loopback listener without accessing the internet. UI translations live in `Sources/App/Resources/{en,es}.lproj/Localizable.strings`; add new keys to both files.

## Optional local DMG

```sh
./scripts/build-dmg.sh
```

This uses the same app assembly as the installer and produces `dist/Muda-0.1.1-arm64.dmg`, with an `/Applications` shortcut inside the image. Override `VERSION` (`X.Y.Z`), `BUILD_NUMBER`, `ICON_PATH`, or `OUTPUT_DIR` through the environment; this script resolves relative paths from the repository root. Ad hoc signing is not Developer ID signing or notarization.

The editable icon, 1024 × 1024 PNG, and ICNS are in `Assets/AppIcon/`. Regenerate them with:

```sh
swift Assets/AppIcon/AppIcon.swift
iconutil -c icns .build/Muda.iconset -o Assets/AppIcon/AppIcon.icns
```

## Versioning and distribution

- Pull requests to `main`, including forks, run the Swift tests, build, and temporary installation checks on Apple Silicon with read-only permissions and no secrets. Version tags run the same checks.
- Starting with 0.1.1, releases are source-only. `main` is locked: pull requests are open for review and cannot be merged. Each `vX.Y.Z` tag points to the tested commit on its release branch. GitHub generates the source archives; the release does not attach a DMG. The workflow does not publish releases or upload artifacts.

## License

[MIT](LICENSE).
