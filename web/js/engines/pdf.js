import { PDFDocument } from "../vendor/pdf-lib.js";
import { ConversionError } from "../errors.js";
import { checkCancelled, checkRasterSize } from "../limits.js";
import { decodeImage, flattenWhite } from "./images.js";
import { inputFormat } from "../formats.js";
import { asBytes, latin1, startsWith } from "./text.js";

let pdfjsReady;

async function pdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = import("../vendor/pdfjs/pdf.mjs").then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.mjs", import.meta.url).href;
      return mod;
    });
  }
  return pdfjsReady;
}

export function assertPdfOpenable(bytes) {
  const data = asBytes(bytes);
  if (!startsWith(data, [0x25, 0x50, 0x44, 0x46])) throw new ConversionError("invalid");
  if (pdfLooksEncrypted(data)) throw new ConversionError("passwordProtected");
}

export async function pdfToImages(bytes, format, signal, progress) {
  const data = asBytes(bytes);
  assertPdfOpenable(data);
  const lib = await pdfjs();
  let doc;
  try {
    doc = await lib.getDocument({ data: data.slice(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  } catch (error) {
    if (error?.name === "PasswordException") throw new ConversionError("passwordProtected");
    throw new ConversionError("invalid");
  }
  if (!doc.numPages) throw new ConversionError("invalid");
  const outputs = [];
  try {
    for (let index = 1; index <= doc.numPages; index += 1) {
      checkCancelled(signal);
      progress?.(index, doc.numPages);
      checkCancelled(signal);
      const page = await doc.getPage(index);
      const viewport = page.getViewport({ scale: 2 });
      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);
      checkRasterSize(width, height);
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const pixels = ctx.getImageData(0, 0, width, height);
      const { encodeImage } = await import("./images.js");
      outputs.push(await encodeImage({ width, height, data: pixels.data }, format, signal));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return outputs;
}

export async function imagesToPdf(files, signal, progress) {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < files.length; index += 1) {
    checkCancelled(signal);
    progress?.(index, files.length);
    const file = files[index];
    const format = inputFormat(file.name);
    const image = flattenWhite(await decodeImage(file.bytes, format, signal));
    const ratio = Math.min(1, 1440 / Math.max(image.width, image.height));
    const width = image.width * ratio;
    const height = image.height * ratio;
    const page = pdf.addPage([width, height]);
    const png = await pngBytes(image);
    const embedded = await pdf.embedPng(png);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
  }
  checkCancelled(signal);
  return pdf.save();
}

async function pngBytes(image) {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}

function pdfLooksEncrypted(bytes) {
  const text = latin1(bytes.subarray(0, Math.min(bytes.length, 2_000_000)));
  if (/\/Encrypt[\s\/<\[]/.test(text)) return true;
  const tail = latin1(bytes.subarray(Math.max(0, bytes.length - 4096)));
  return /\/Encrypt[\s\/<\[]/.test(tail);
}
