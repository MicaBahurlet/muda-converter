import { probeHeic } from "./engines/heic.js";

export async function detectCapabilities() {
  const canvas = typeof OffscreenCanvas === "function";
  const imageEncoders = [];
  if (canvas) {
    imageEncoders.push("png", "jpg");
  }
  const heic = await probeHeic();
  if (heic.encode) imageEncoders.push("heic");
  return {
    imageEncoders,
    heicDecode: heic.decode,
    heicEncode: heic.encode,
    worker: typeof Worker === "function",
  };
}
