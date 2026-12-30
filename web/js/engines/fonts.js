import { ConversionError } from "../errors.js";

const PRIMARY = {
  regular: "DejaVuSans.ttf",
  bold: "DejaVuSans-Bold.ttf",
  italic: "DejaVuSans-Oblique.ttf",
  boldItalic: "DejaVuSans-BoldOblique.ttf",
  symbols: "NotoSansSymbols2-Regular.ttf",
};

const FALLBACK = {
  cjk: "fallback/NotoSansSC.ttf",
  emoji: "fallback/NotoEmoji.ttf",
};

const cache = new Map();

export function fontUrl(name) {
  return new URL(`../../fonts/${name}`, import.meta.url);
}

export async function loadFontBytes(name) {
  if (cache.has(name)) return cache.get(name);
  const pending = readBytes(fontUrl(name)).catch((error) => {
    cache.delete(name);
    throw error;
  });
  cache.set(name, pending);
  return pending;
}

export async function loadPrimaryFonts() {
  const entries = await Promise.all(Object.entries(PRIMARY).map(async ([key, file]) => [key, await loadFontBytes(file)]));
  return Object.fromEntries(entries);
}

export async function loadFallbackFont(kind) {
  return loadFontBytes(FALLBACK[kind]);
}

export function needsCjk(text) {
  return /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/u.test(text);
}

export function needsEmoji(text) {
  return /\p{Extended_Pictographic}/u.test(text);
}

async function readBytes(url) {
  try {
    if (url.protocol === "file:") {
      const { readFile } = await import("node:fs/promises");
      const { fileURLToPath } = await import("node:url");
      return new Uint8Array(await readFile(fileURLToPath(url)));
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`No se pudo leer la fuente ${url.pathname}`);
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    if (error?.code === "fontUnavailable") throw error;
    throw new ConversionError("fontUnavailable");
  }
}
