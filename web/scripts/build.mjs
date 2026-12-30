import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const vendor = join(root, "js", "vendor");

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(vendor, "elheif"), { recursive: true });
mkdirSync(join(vendor, "pdfjs"), { recursive: true });

writeVendor();
for (const entry of ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "icons"]) {
  cpSync(join(root, entry), join(dist, entry), { recursive: true });
}
writeFileSync(join(dist, ".nojekyll"), "");
console.log("Built web/dist");

function writeVendor() {
  cpSync(join(root, "node_modules/pdf-lib/dist/pdf-lib.esm.min.js"), join(vendor, "pdf-lib.js"));
  cpSync(join(root, "node_modules/fflate/esm/browser.js"), join(vendor, "fflate.js"));
  cpSync(join(root, "node_modules/pdfjs-dist/build/pdf.mjs"), join(vendor, "pdfjs/pdf.mjs"));
  cpSync(join(root, "node_modules/pdfjs-dist/build/pdf.worker.mjs"), join(vendor, "pdfjs/pdf.worker.mjs"));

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

function wrapUmd(source, globalName) {
  return `const module = { exports: {} };
const exports = module.exports;
${source}
const value = module.exports && Object.keys(module.exports).length ? module.exports : globalThis.${globalName};
globalThis.${globalName} = value;
export default value;
`;
}
