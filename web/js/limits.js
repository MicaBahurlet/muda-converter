import { ConversionError } from "./errors.js";

export const MAX_PIXELS = 40_000_000;
export const MAX_SIDE = 20_000;
export const MAX_DOCUMENT = 16 * 1024 * 1024;
export const MAX_ARCHIVE = 64 * 1024 * 1024;

export function checkRasterSize(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new ConversionError("invalid");
  }
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new ConversionError("tooLarge");
  }
}

export function checkCancelled(signal) {
  if (signal?.aborted) {
    const error = new Error("cancelled");
    error.name = "CancellationError";
    error.code = "cancelled";
    throw error;
  }
}
