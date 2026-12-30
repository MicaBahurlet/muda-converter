# Muda web

Versión estática de Muda. Convierte archivos en el navegador, sin cuentas ni subida de documentos.

## Requisitos

Node.js 20 o posterior. El resultado de `npm run build` es la carpeta `dist/`, apta para servirse en `/muda-converter/`.

```sh
cd web
npm ci
npm test
npm run build
npm run preview
```

`npm test` reconstruye `dist/`, ejecuta las pruebas de documentos en Node y la matriz de riesgo en Chromium: HEIC de entrada y salida, PDF multipágina con recorte y rotación, TIFF/WebP, HTML sin red, archivos cifrados, Unicode en PDF, ayuda de instalación y recarga sin conexión bajo `/muda-converter/`.

`npm run test:matrix` repite esa matriz en Chromium, Firefox, WebKit, iPhone 13 (WebKit) y Pixel 7 (Chromium). También convierte una foto de varios megapíxeles, un PDF de varias páginas con texto y DOCX/RTF creados con `textutil` cuando esas herramientas están disponibles. En CI, `npm test` usa Chromium y no depende de herramientas de macOS; el workflow del PR suma Firefox.

El service worker usa el prefijo de caché `muda-web-` y, al activarse, borra solo cachés de Muda. La fuente de emoji entra en el precache. La fuente CJK no se precarga: si no está en caché y no hay red, la conversión informa `fontUnavailable`.

## Privacidad y alcance

- El procesamiento ocurre en un worker local. No hay API ni envío de archivos.
- Los originales no se modifican. El navegador descarga copias `*-muda`.
- No se descifran PDF ni DOCX protegidos.
- El HTML se lee como contenido: no se ejecutan scripts ni se cargan recursos.
- HEIC de salida solo se ofrece si el motor WASM puede codificar y volver a decodificar un archivo HEIC real.

## Licencias de terceros

Ver `THIRD_PARTY.md`. El crédito de la app enlaza a https://micaela-bahurlet.vercel.app/.
