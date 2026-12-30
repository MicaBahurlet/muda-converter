import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const vendor = join(root, "js", "vendor");
const fonts = join(root, "fonts");

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(vendor, "elheif"), { recursive: true });
mkdirSync(join(vendor, "pdfjs"), { recursive: true });
mkdirSync(join(fonts, "fallback"), { recursive: true });

writeVendor();
copyFonts();
for (const entry of ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "icons", "fonts", "LICENSE", "THIRD_PARTY.md", "licenses"]) {
  cpSync(join(root, entry), join(dist, entry), { recursive: true });
}
writeFileSync(join(dist, ".nojekyll"), "");
console.log("Built web/dist");

function writeVendor() {
  cpSync(join(root, "node_modules/pdf-lib/dist/pdf-lib.esm.min.js"), join(vendor, "pdf-lib.js"));
  cpSync(join(root, "node_modules/fflate/esm/browser.js"), join(vendor, "fflate.js"));
  cpSync(join(root, "node_modules/pdfjs-dist/build/pdf.mjs"), join(vendor, "pdfjs/pdf.mjs"));
  cpSync(join(root, "node_modules/pdfjs-dist/build/pdf.worker.mjs"), join(vendor, "pdfjs/pdf.worker.mjs"));
  const fontkit = readFileSync(join(root, "node_modules/@pdf-lib/fontkit/dist/fontkit.es.js"), "utf8")
    .replace("import pako from 'pako';", "import pako from './pako.js';");
  writeFileSync(join(vendor, "fontkit.js"), fontkit);

  const pako = readFileSync(join(root, "node_modules/pako/dist/pako.js"), "utf8");
  writeFileSync(join(vendor, "pako.js"), wrapUmd(pako, "pako"));
  const utif = readFileSync(join(root, "node_modules/utif/UTIF.js"), "utf8");
  writeFileSync(join(vendor, "utif.js"), wrapUmd(utif, "UTIF"));

  const wasm = readFileSync(join(root, "node_modules/elheif/pkg/elheif-wasm.js"), "utf8");
  writeFileSync(join(vendor, "elheif/elheif-wasm.js"), wasm);
  writeFileSync(join(vendor, "elheif/index.js"), `import "./elheif-wasm.js";
const initElheif = globalThis.__init__ELHEIF_MODULE;
let ready = null;
const readyPromise = new Promise((resolve) => { ready = resolve; });
let started = false;
const elheif = {};
export async function ensureInitialized() {
  if (started) return readyPromise;
  started = true;
  elheif.onRuntimeInitialized = () => ready();
  initElheif(elheif);
  return readyPromise;
}
function checkReady() {
  if (!elheif.jsDecodeImage) throw new Error("HEIC engine is not ready");
}
export function jsDecodeImage(buf) { checkReady(); return elheif.jsDecodeImage(buf); }
export function jsEncodeImage(buf, width, height) { checkReady(); return elheif.jsEncodeImage(buf, width, height); }
`);
}

function copyFonts() {
  for (const name of ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSans-Oblique.ttf", "DejaVuSans-BoldOblique.ttf"]) {
    copyFileSync(join(root, "node_modules/dejavu-fonts-ttf/ttf", name), join(fonts, name));
  }
}

function wrapUmd(source, globalName) {
  return `const module = { exports: {} };
const exports = module.exports;
${source}
const value = module.exports && Object.keys(module.exports).length ? module.exports : globalThis.${globalName};
globalThis.${globalName} = value;
export default value;
`;
}
