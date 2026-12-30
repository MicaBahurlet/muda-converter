import { ConversionError } from "../errors.js";
import { checkCancelled, checkRasterSize } from "../limits.js";
import { decodeHeic, encodeHeic, isHeic } from "./heic.js";
import { asBytes, startsWith } from "./text.js";

export async function decodeImage(bytes, format, signal) {
  checkCancelled(signal);
  const data = asBytes(bytes);
  if (!matchesSignature(data, format)) throw new ConversionError("invalid");
  if (format === "heic") return decodeHeic(data);
  if (format === "tiff") {
    try {
      return await decodeBitmap(data, signal);
    } catch {
      return decodeTiff(data, signal);
    }
  }
  return decodeBitmap(data, signal);
}

export async function encodeImage(image, format, signal) {
  checkCancelled(signal);
  checkRasterSize(image.width, image.height);
  if (format === "png") return canvasEncode(image, "image/png", true);
  const opaque = flattenWhite(image);
  if (format === "jpg") return canvasEncode(opaque, "image/jpeg", false, 0.9);
  if (format === "heic") return encodeHeic(opaque.data, opaque.width, opaque.height);
  throw new ConversionError("unsupported");
}

export function flattenWhite(image) {
  const data = new Uint8ClampedArray(image.width * image.height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = image.data[i + 3] / 255;
    data[i] = Math.round(image.data[i] * alpha + 255 * (1 - alpha));
    data[i + 1] = Math.round(image.data[i + 1] * alpha + 255 * (1 - alpha));
    data[i + 2] = Math.round(image.data[i + 2] * alpha + 255 * (1 - alpha));
    data[i + 3] = 255;
  }
  return { width: image.width, height: image.height, data };
}

async function decodeBitmap(bytes, signal) {
  checkCancelled(signal);
  const blob = new Blob([bytes]);
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    throw new ConversionError("invalid");
  }
  try {
    checkRasterSize(bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: pixels.width, height: pixels.height, data: pixels.data };
  } finally {
    bitmap.close();
  }
}

async function decodeTiff(bytes, signal) {
  checkCancelled(signal);
  const UTIF = await loadUtif();
  let pages;
  try {
    pages = UTIF.decode(bytes);
  } catch {
    throw new ConversionError("invalid");
  }
  if (!pages?.length) throw new ConversionError("invalid");
  const page = pages[0];
  UTIF.decodeImage(bytes, page);
  const rgba = UTIF.toRGBA8(page);
  checkRasterSize(page.width, page.height);
  return { width: page.width, height: page.height, data: new Uint8ClampedArray(rgba) };
}

async function canvasEncode(image, type, keepAlpha, quality) {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  const pixels = new ImageData(image.data, image.width, image.height);
  if (!keepAlpha) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, image.width, image.height);
  }
  ctx.putImageData(pixels, 0, 0);
  const blob = await canvas.convertToBlob(quality ? { type, quality } : { type });
  return new Uint8Array(await blob.arrayBuffer());
}

function matchesSignature(bytes, format) {
  if (format === "png") return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]);
  if (format === "jpg") return startsWith(bytes, [0xff, 0xd8, 0xff]);
  if (format === "heic") return isHeic(bytes);
  if (format === "tiff") return startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a]);
  if (format === "webp") return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  return false;
}

let utifReady;
async function loadUtif() {
  if (!utifReady) {
    utifReady = (async () => {
      const pako = await import("../vendor/pako.js");
      globalThis.pako = pako.default || pako;
      const utif = await import("../vendor/utif.js");
      return utif.default || globalThis.UTIF;
    })();
  }
  return utifReady;
}
