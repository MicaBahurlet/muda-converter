import { ConversionError } from "../errors.js";
import { checkRasterSize } from "../limits.js";

let ready;

async function load() {
  if (!ready) {
    ready = import("../vendor/elheif/index.js").then(async (mod) => {
      await Promise.race([
        mod.ensureInitialized(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("HEIC engine timeout")), 15000)),
      ]);
      return mod;
    });
  }
  return ready;
}

export async function probeHeic() {
  try {
    const mod = await load();
    const rgba = new Uint8Array([20, 80, 200, 255, 200, 40, 40, 255, 40, 180, 80, 255, 240, 240, 240, 255]);
    const encoded = mod.jsEncodeImage(rgba, 2, 2);
    if (encoded.err || !encoded.data?.length) return { decode: false, encode: false };
    const bytes = Uint8Array.from(encoded.data);
    if (!isHeic(bytes)) return { decode: false, encode: false };
    const decoded = mod.jsDecodeImage(bytes);
    const image = decoded.data?.[0];
    const ok = !decoded.err && image?.width === 2 && image?.height === 2 && image.data?.length >= 16;
    return { decode: ok, encode: ok };
  } catch {
    return { decode: false, encode: false };
  }
}

export async function decodeHeic(bytes) {
  const mod = await load();
  const decoded = mod.jsDecodeImage(bytes);
  const image = decoded.data?.[0];
  if (decoded.err || !image) throw new ConversionError("invalid");
  checkRasterSize(image.width, image.height);
  const expected = image.width * image.height * 4;
  if (!image.data || image.data.length < expected) throw new ConversionError("invalid");
  const pixels = Uint8Array.from(image.data.subarray(0, expected));
  return {
    width: image.width,
    height: image.height,
    data: pixels instanceof Uint8ClampedArray ? pixels : new Uint8ClampedArray(pixels),
  };
}

export async function encodeHeic(rgba, width, height) {
  const mod = await load();
  const input = rgba instanceof Uint8Array ? rgba : Uint8Array.from(rgba);
  const encoded = mod.jsEncodeImage(input, width, height);
  if (encoded.err || !encoded.data?.length) throw new ConversionError("cannotWrite");
  const bytes = Uint8Array.from(encoded.data);
  if (!isHeic(bytes)) throw new ConversionError("cannotWrite");
  const decoded = mod.jsDecodeImage(bytes);
  if (decoded.err || decoded.data?.[0]?.width !== width || decoded.data?.[0]?.height !== height) {
    throw new ConversionError("cannotWrite");
  }
  return bytes;
}

export function isHeic(bytes) {
  if (bytes.length < 12) return false;
  const brand = String.fromCharCode(...bytes.slice(4, 12));
  return brand.startsWith("ftyp") && /heic|heif|mif1|msf1|heim|heis|hevx/.test(
    String.fromCharCode(...bytes.slice(8, Math.min(bytes.length, 32))),
  );
}
