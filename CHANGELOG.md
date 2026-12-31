# Changelog

## 0.1.1 — Distribución desde el código fuente / Source release

- Instalador local para macOS 14+ en Apple Silicon, con Swift 6+ y firma ad hoc. Conserva cualquier instalación o enlace existente. / Local ad hoc signed installer for macOS 14+ on Apple Silicon with Swift 6+. Existing installations and symlinks are left untouched.
- El armado de la app se comparte con el empaquetador DMG opcional. / The optional DMG packager shares the same app assembly.
- Pruebas de instalación temporal para PR de forks y tags, solo lectura y sin secretos. Los tags distribuyen código fuente sin adjuntar DMG. / Temporary install checks on fork PRs and tags, with read-only permissions and no secrets. Tags distribute source without DMG attachments.
- Licencia MIT e instrucciones en español e inglés. / MIT license and instructions in Spanish and English.

## 0.1.0 — Beta

- Conversión local de imágenes, PDF y documentos simples; modos por lote, imágenes a un PDF y PDF a imágenes por página.
- Ventana SwiftUI bilingüe con arrastrar y soltar, selección de archivos, progreso, cancelación, resultados en Finder y crédito.
- Ícono macOS original y empaquetado local con firma ad hoc.
- Pruebas sintéticas de interoperabilidad, orientación, privacidad, cancelación y colisiones.
- CI en Apple Silicon y artefactos versionados con SHA-256. Beta para macOS 14 o superior sin notarización.
