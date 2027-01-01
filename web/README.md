# Muda web

Versión estática de Muda. Convierte archivos en el navegador, sin cuentas ni subida de documentos. La base prevista de publicación es `/muda-converter/`; los recursos usan rutas relativas.

La app publicada está en [https://micabahurlet.github.io/muda-converter/](https://micabahurlet.github.io/muda-converter/). Cada push a `main` la prueba, construye y despliega con GitHub Pages.

## Requisitos

Node.js 20 o posterior. El resultado de `npm run build` es la carpeta `dist/`, apta para servirse en `/muda-converter/`.

```sh
cd web
npm ci
npm test
npm run build
npm run preview
```

`npm run preview` sirve esa misma base en `http://127.0.0.1:4173/muda-converter/`, o en `PORT` si hace falta otro puerto.

`npm test` reconstruye `dist/`, ejecuta las pruebas de documentos en Node y la matriz de riesgo en Chromium: HEIC de entrada y salida, PDF multipágina con recorte y rotación, TIFF/WebP, HTML sin red, archivos cifrados, Unicode en PDF, ayuda de instalación y recarga sin conexión bajo `/muda-converter/`.

`npm run test:matrix` repite esa matriz en Chromium, Firefox, WebKit, iPhone 13 (WebKit) y Pixel 7 (Chromium). También convierte una foto de varios megapíxeles, un PDF de varias páginas con texto y DOCX/RTF creados con `textutil` cuando esas herramientas están disponibles. En CI, `npm test` usa Chromium y no depende de herramientas de macOS; el workflow del PR suma Firefox.

## Uso

Arrastrá archivos o elegilos. Muda web ofrece las salidas que todo el lote tiene en común: imágenes a PNG, JPG, HEIC o PDF; PDF a PNG o JPG por página; documentos simples a PDF, DOCX, RTF o TXT. Con dos o más imágenes y salida PDF se puede unir el lote en un solo PDF.

Los originales no se modifican. El navegador descarga copias:

- `{nombre}-muda.{ext}`
- `{nombre}-muda-combined.pdf` si se unen imágenes
- `{nombre}-muda-p001.png` o `.jpg` (y siguientes) si el origen es un PDF
- Si dos resultados del mismo lote coinciden en el nombre, se agrega `-2`, `-3`, etc. Esa colisión se resuelve entre las descargas del lote, no contra archivos del disco.

Hay **Descargar resultado** o **Descargar resultados** según haya uno o varios archivos. Un fallo no detiene el resto del lote. Al cancelar se conservan los resultados ya terminados.

El idioma inicial sale de `localStorage` (`muda-lang`) o, si no hay valor guardado, del idioma del navegador cuando empieza por `es`; si no, inglés. El botón de idioma alterna español e inglés.

## PWA y sin conexión

Muda web es una PWA instalable. El service worker usa el prefijo de caché `muda-web-` y, al activarse, borra solo cachés de Muda. Después de la primera carga completa puede usarse sin conexión. **Instalar app** y **Cómo instalar** explican el aviso del navegador, Safari, Firefox y el celular.

La fuente de emoji entra en el precache. La fuente CJK no se precarga: si no está en caché y no hay red, la conversión informa `fontUnavailable`. El resto de conversiones sigue disponible sin red. Si un PDF de documento no puede representar algún carácter, la app muestra un aviso con esos caracteres.

## Privacidad y alcance

- El procesamiento ocurre en un worker local. No hay API ni envío de archivos.
- Los originales no se modifican. El navegador descarga copias con el sufijo `-muda`.
- No se descifran PDF ni DOCX protegidos.
- El HTML se lee como contenido: no se ejecutan scripts ni se cargan recursos.
- HEIC de entrada y de salida dependen del motor WASM: la app prueba si puede codificar un HEIC real y volver a decodificarlo. Si esa prueba falla, un HEIC de entrada se informa como no compatible y HEIC de salida no se ofrece.
- Los mismos límites de tamaño que la app Mac: 40 megapíxeles o 20 000 píxeles de lado; documentos hasta 16 MiB de contenido; DOCX hasta 64 MiB comprimidos.

## Licencias

`LICENSE` de esta carpeta es MIT (Copyright 2026 Micaela Bahurlet). Los avisos de terceros están en `THIRD_PARTY.md`. El artefacto de `dist/` incluye ambos. En `main` no hay licencia en la raíz del repositorio.

El crédito de la app enlaza a https://micaela-bahurlet.vercel.app/.
