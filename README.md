# Muda

Muda convierte imágenes, PDF y documentos simples. Hay una app nativa para macOS y una versión web estática. Ninguna pide cuenta ni sube archivos. En la Mac, la conversión no necesita conexión a internet.

Hecho por / Made by [Micaela Bahurlet](https://micaela-bahurlet.vercel.app/).

La app web publicada está en [https://micabahurlet.github.io/muda-converter/](https://micabahurlet.github.io/muda-converter/).

## Uso y formatos

Arrastrá archivos a la ventana o elegilos con el selector. También podés usar ⌘O para elegir, Return para convertir y Escape para cancelar. Muda ofrece las salidas que todos los archivos del lote tienen en común. Elegí un formato y convertí; el resultado incluye un botón para mostrar los archivos en Finder.

- **Imágenes:** PNG, JPG/JPEG, HEIC, TIFF/TIF y WebP → PNG, JPG, HEIC o PDF. Para crear un PDF con varias imágenes, activá «Unir las imágenes en un solo PDF». El orden es el de la selección que muestra Muda.
- **PDF:** → PNG o JPG, un archivo por página a 144 ppp. Respeta el recorte y la orientación de cada página. No convierte PDF a texto ni hace OCR.
- **Documentos simples:** DOCX, RTF, TXT y HTML/HTM → PDF con texto seleccionable, DOCX, RTF o TXT UTF-8. TXT lee UTF-8 y UTF-16/32 con BOM. El PDF de texto usa páginas A4 con márgenes fijos.

Si el lote mezcla tipos sin una salida común, Muda no ofrece formatos. El original no se modifica. Los resultados se crean en la misma carpeta con el sufijo `-muda`; si el nombre existe, se agrega `-2`, `-3`, etc. El PDF combinado usa `-muda-combined.pdf`. Las páginas de PDF suman `-p001`, `-p002`, etc. Al cancelar, los resultados ya terminados se conservan; no se publican páginas parciales del PDF en curso ni un PDF combinado incompleto. La cancelación puede esperar a que finalice una operación nativa.

El menú de la app abre **Acerca de Muda**, con el crédito y el enlace al portfolio. La versión aparece en el `.app` empaquetado.

La interfaz sigue el idioma de la app (español o inglés). El idioma de respaldo es inglés.

## Alcance y privacidad

- Muda aplica la orientación de las imágenes y reencodea el píxel, sin copiar metadatos. PNG conserva la transparencia; JPG, HEIC y PDF de imágenes usan fondo blanco. Se convierte la imagen principal de HEIC, o la primera página/fotograma de TIFF y WebP; no se conserva la animación.
- DOCX y RTF priorizan texto y formato básico. No preservan diseños complejos de Word, encabezados, pies, estilos avanzados, imágenes ni adjuntos. Las tablas de DOCX se simplifican a texto. HTML no se muestra como página web: se lee el contenido y se conserva la estructura básica (títulos, párrafos, listas, énfasis). No se cargan imágenes, fuentes, CSS, scripts, enlaces ni otros recursos, ni siquiera si están en la Mac.
- No se descifran archivos: usá una copia desbloqueada de los PDF o DOCX protegidos. Los archivos que el lector nativo no puede abrir se reportan como inválidos. Para acotar el consumo de memoria, el límite de imágenes y páginas rasterizadas es 40 megapíxeles o 20 000 píxeles de lado; los documentos se leen hasta 16 MiB de contenido y los archivos DOCX hasta 64 MiB comprimidos.
- La conversión en la Mac no pide ni envía datos por red. El enlace del crédito, abierto de forma explícita, lleva al portfolio en el navegador.

## Web

La carpeta `web/` contiene Muda web: la misma conversión en el navegador, con motores JavaScript y WASM. No comparte el código Swift de la app Mac ni escribe archivos junto al original. El navegador descarga copias con el mismo esquema de nombres (`*-muda`, `-muda-combined.pdf`, `-p001`). Se puede instalar como PWA; después de la primera carga completa puede usarse sin conexión. El idioma se elige en la página (español o inglés).

Instrucciones, nombres de descarga, HEIC, fuentes CJK y licencias: `web/README.md`.

## Desarrollo

La app Mac requiere macOS 14 o superior en Apple Silicon. Para compilar y probar, usar las Xcode Command Line Tools con Swift 6.0 o posterior. No hace falta instalar Xcode.

```sh
swift build
swift run Muda
swift test --disable-xctest
```

La versión web requiere Node.js 20 o posterior:

```sh
cd web
npm ci
npm test
npm run build
npm run preview
```

`npm run preview` sirve el artefacto en `http://127.0.0.1:4173/muda-converter/`.

- `Sources/App`: target `MudaApp`, producto ejecutable `Muda`.
- `Sources/Core`: biblioteca `MudaCore`; ImageIO y Core Graphics para imágenes y PDF, AppKit y Core Text para documentos, y el lector nativo de XML/HTML más `/usr/bin/unzip` para el contenido DOCX.
- `Tests/CoreTests`: target `MudaCoreTests`, con Swift Testing y fixtures sintéticas. La prueba de HTML usa un receptor de loopback para detectar solicitudes: no accede a internet.
- `Sources/App/Resources/{en,es}.lproj/Localizable.strings`: textos de la app; el idioma de respaldo es inglés. El código de la ventana carga `Muda_MudaApp.bundle` desde `Contents/Resources` y usa `Bundle.module` cuando se ejecuta con SwiftPM. Agregar cada nueva clave en ambos idiomas.

## Empaquetado local

`Assets/AppIcon/` incluye el original vectorial editable en Swift/Core Graphics, un PNG de 1024 × 1024 y un ICNS con tamaños estándar y Retina. Para regenerarlos:

```sh
swift Assets/AppIcon/AppIcon.swift
iconutil -c icns .build/Muda.iconset -o Assets/AppIcon/AppIcon.icns
```

```sh
./scripts/build-dmg.sh
```

El script compila para `arm64`, incluye el ícono y el bundle de recursos, firma la app de forma ad hoc y crea `dist/Muda-0.1.0-arm64.dmg` con un acceso a `/Applications`. El valor por defecto de `VERSION` en este árbol es `0.1.0`. Se pueden indicar `VERSION` (formato `X.Y.Z`), `BUILD_NUMBER`, `ICON_PATH` y `OUTPUT_DIR` por entorno. Las rutas relativas parten de la raíz del repo. La firma ad hoc no equivale a firma Developer ID ni notarización.

## Versionado y distribución

El repositorio [MicaBahurlet/muda-converter](https://github.com/MicaBahurlet/muda-converter) es público. Este árbol corresponde a `main` después de fusionar la app web y la interfaz actual.

- Los PR a `main` ejecutan las pruebas y compilan en Apple Silicon.
- Los PR que tocan `web/` instalan, prueban y construyen la app web; el artefacto queda en Actions.
- Cada push a `main` prueba la app web, construye `web/dist` y lo publica en GitHub Pages: [https://micabahurlet.github.io/muda-converter/](https://micabahurlet.github.io/muda-converter/).
- Un tag `vX.Y.Z` repite las pruebas, empaqueta esa versión con su SHA-256 y deja ambos como artefacto de Actions. El workflow no publica releases ni usa credenciales de otro repositorio.

En GitHub, la release más reciente es [v0.1.1](https://github.com/MicaBahurlet/muda-converter/releases/tag/v0.1.1): solo código fuente, sin DMG, de una línea de commits distinta de `main`. El empaquetador de esta rama sigue en `0.1.0`.

Las betas públicas con DMG están en [MicaBahurlet/mac-app-downloads](https://github.com/MicaBahurlet/mac-app-downloads). La prerelease publicada de Muda es `muda-v0.1.0`. Para una beta nueva: verificar el DMG construido desde el tag, renombrarlo `Muda-X.Y.Z.dmg`, recalcular el checksum con ese nombre y adjuntar solo esos dos archivos y notas de versión. No publicar código fuente ni fixtures y no reemplazar archivos de una versión publicada.

En este árbol no hay `LICENSE` en la raíz. La app web incluye `web/LICENSE` (MIT) y `web/THIRD_PARTY.md`.
