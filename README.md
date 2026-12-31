# Muda

[English](README.en.md)

Muda convierte imágenes, PDF y documentos simples en tu Mac. No requiere cuenta, dependencias externas ni conexión a internet.

Hecho por / Made by [Micaela Bahurlet](https://micaela-bahurlet.vercel.app/).

## Instalación desde el código fuente

Muda 0.1.1 requiere macOS 14 o posterior, una Mac con Apple Silicon y una terminal `arm64` nativa (sin Rosetta). Instalá o actualizá las Xcode Command Line Tools para tener Swift 6.0 o posterior; no hace falta Xcode completo. Podés comprobarlo con `uname -m` y `swift --version`.

Descargá y descomprimí el código fuente del tag `v0.1.1`, o cloná este repositorio y seleccioná ese tag. Desde la raíz del código descargado:

```sh
bash scripts/install-local.sh
```

El script compila y verifica una app con firma ad hoc local, con ícono y recursos en ambos idiomas. La instala en `~/Applications/Muda.app`, lista para abrir desde Finder. No necesita `sudo`, no monta un DMG, no escribe en `/Applications` ni modifica Gatekeeper o la cuarentena.

Si ya existe `Muda.app` en el destino, aunque sea un archivo o un enlace simbólico roto, el instalador no lo modifica. Mové manualmente esa app, archivo o enlace fuera de la carpeta de destino y volvé a ejecutar el comando. No hay opción para forzar el reemplazo.

Para probar la instalación o usar otra carpeta de usuario:

```sh
destino="$(mktemp -d)"
bash scripts/install-local.sh --destination "$destino"
```

`--destination` recibe una carpeta, no la ruta a `Muda.app`. Las rutas relativas parten del directorio desde donde invocás el script.

## Uso y formatos

Arrastrá archivos a la ventana o elegilos con el selector. Muda ofrece las salidas que todos los archivos del lote tienen en común. Elegí un formato y convertí; el resultado incluye un botón para mostrar los archivos en Finder.

- **Imágenes:** PNG, JPG/JPEG, HEIC, TIFF/TIF y WebP → PNG, JPG, HEIC o PDF. Para crear un PDF con varias imágenes, activá «Unir las imágenes en un solo PDF». El orden es el de la selección que muestra Muda.
- **PDF:** → PNG o JPG, un archivo por página a 144 ppp. Respeta el recorte y la orientación de cada página. No convierte PDF a texto ni hace OCR.
- **Documentos simples:** DOCX, RTF, TXT y HTML/HTM → PDF con texto seleccionable, DOCX, RTF o TXT UTF-8. TXT lee UTF-8 y UTF-16/32 con BOM. El PDF de texto usa páginas A4 con márgenes fijos.

El original no se modifica. Los resultados se crean en la misma carpeta con el sufijo `-muda`; si el nombre existe, se agrega `-2`, `-3`, etc. Las páginas de PDF suman `-p001`, `-p002`, etc. Al cancelar, los resultados ya terminados se conservan; no se publican páginas parciales del PDF en curso ni un PDF combinado incompleto. La cancelación puede esperar a que finalice una operación nativa.

## Alcance y privacidad

- Muda aplica la orientación de las imágenes y reencodea el píxel, sin copiar metadatos. PNG conserva la transparencia; JPG, HEIC y PDF de imágenes usan fondo blanco. Se convierte la imagen principal de HEIC, o la primera página/fotograma de TIFF y WebP; no se conserva la animación.
- DOCX y RTF priorizan texto y formato básico. No preservan diseños complejos de Word, encabezados, pies, estilos avanzados, imágenes ni adjuntos. Las tablas de DOCX se simplifican a texto. HTML no se muestra como página web: se lee el contenido y se conserva la estructura básica (títulos, párrafos, listas, énfasis). No se cargan imágenes, fuentes, CSS, scripts, enlaces ni otros recursos, ni siquiera si están en la Mac.
- No se descifran archivos: usá una copia desbloqueada de los PDF o DOCX protegidos. Los archivos que el lector nativo no puede abrir se reportan como inválidos. Para acotar el consumo de memoria, el límite de imágenes y páginas rasterizadas es 40 megapíxeles o 20 000 píxeles de lado; los documentos se leen hasta 16 MiB de contenido y los archivos DOCX hasta 64 MiB comprimidos.
- La conversión no pide ni envía datos por red. El enlace del crédito, abierto de forma explícita, lleva al portfolio en el navegador.

## Desarrollo

La app requiere macOS 14 o superior en Apple Silicon. Para compilar y probar, usar las Xcode Command Line Tools con Swift 6.0 o posterior. No hace falta instalar Xcode.

```sh
swift build
swift run Muda
swift test --disable-xctest
bash scripts/test-install-local.sh
```

La versión web estática vive en `web/`. Se instala, prueba y construye con `npm ci`, `npm test` y `npm run build` dentro de esa carpeta. El artefacto resultante se sirve en `/muda-converter/`.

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

El script opcional comparte el armado de la app con el instalador y crea `dist/Muda-0.1.1-arm64.dmg` con un acceso a `/Applications` dentro de la imagen. Se pueden indicar `VERSION` (formato `X.Y.Z`), `BUILD_NUMBER`, `ICON_PATH` y `OUTPUT_DIR` por entorno. En este script, las rutas relativas parten de la raíz del repo. La firma ad hoc no equivale a firma Developer ID ni notarización.

## Versionado y distribución

- Los PR a `main`, incluidos los de forks, ejecutan pruebas, compilación e instalación temporal en Apple Silicon con permisos de solo lectura y sin secretos. Los tags de versión ejecutan las mismas comprobaciones.
- Desde 0.1.1, las releases distribuyen solo código fuente. `main` está bloqueada: los PR se abren para revisión y no se fusionan. El tag `vX.Y.Z` apunta al commit probado de la rama de release. GitHub genera los archivos de código fuente; la release no adjunta un DMG. El workflow no publica releases ni sube artefactos.

## Licencia

[MIT](LICENSE).
