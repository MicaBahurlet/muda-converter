# Avisos de terceros

El código propio de `web/` se distribuye con la licencia MIT de `LICENSE`.
El artefacto empaquetado incluye también estas bibliotecas y fuentes:

| Componente | Licencia | Uso |
| --- | --- | --- |
| pdf.js (`pdfjs-dist`) | Apache-2.0 | Lectura y rasterizado de PDF |
| pdf-lib | MIT | Escritura de PDF |
| @pdf-lib/fontkit | MIT | Incrustación y subsetting de fuentes |
| fflate | MIT | Lectura y escritura de DOCX |
| UTIF.js | MIT | Lectura de TIFF |
| pako | MIT y zlib | Dependencia de UTIF.js y fontkit |
| DejaVu Sans | Bitstream Vera / dominio público | Latín extendido, griego, cirílico y tipografía |
| Noto Sans Symbols 2, Noto Sans SC, Noto Emoji | SIL Open Font License 1.1 | Símbolos, CJK y emoji |
| elheif | MIT | Envoltorio WASM de HEIC |
| libheif | LGPL-3.0 | Contenedor HEIF/HEIC |
| libde265 | LGPL-3.0 | Decodificación HEVC |
| kvazaar | BSD-3-Clause | Codificación HEVC |

Los textos completos están en `licenses/`. HEIC/HEVC puede estar sujeto a patentes según la jurisdicción; la conversión sigue siendo local.

La LGPL permite distribuir el binario WASM junto a la aplicación siempre que se conserven estos avisos y se ofrezca la posibilidad de sustituir o reenlazar esas bibliotecas. El código fuente correspondiente es el de los proyectos originales:

- https://github.com/strukturag/libheif
- https://github.com/strukturag/libde265
- https://github.com/ultravideo/kvazaar
- https://github.com/hpp2334/elheif

No hay componentes GPL en el artefacto web.
Tipografía de la interfaz: Montserrat, SIL Open Font License 1.1 (`fonts/ui/OFL-Montserrat.txt`).
