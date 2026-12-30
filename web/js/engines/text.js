import { ConversionError } from "../errors.js";
import { MAX_DOCUMENT } from "../limits.js";

export function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new ConversionError("cannotRead");
}

export function readDocumentBytes(input, limit = MAX_DOCUMENT) {
  const bytes = asBytes(input);
  if (bytes.byteLength > limit) throw new ConversionError("tooLarge");
  return bytes;
}

export function decodePlainText(bytes) {
  const data = readDocumentBytes(bytes);
  let encoding = "utf-8";
  if (startsWith(data, [0xff, 0xfe, 0x00, 0x00]) || startsWith(data, [0x00, 0x00, 0xfe, 0xff])) encoding = "utf-32";
  else if (startsWith(data, [0xff, 0xfe]) || startsWith(data, [0xfe, 0xff])) encoding = "utf-16";
  let text;
  try {
    if (encoding === "utf-32") text = decodeUtf32(data);
    else text = new TextDecoder(encoding, { fatal: true }).decode(data);
  } catch {
    throw new ConversionError("invalid");
  }
  if ([...text].some((ch) => {
    const code = ch.codePointAt(0);
    return code < 32 && code !== 9 && code !== 10 && code !== 13;
  })) {
    throw new ConversionError("invalid");
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function startsWith(bytes, prefix) {
  return prefix.every((value, index) => bytes[index] === value);
}

function decodeUtf32(bytes) {
  if (bytes.byteLength % 4) throw new ConversionError("invalid");
  const le = startsWith(bytes, [0xff, 0xfe, 0x00, 0x00]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let text = "";
  for (let offset = 0; offset < bytes.byteLength; offset += 4) {
    const code = view.getUint32(offset, le);
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw new ConversionError("invalid");
    text += String.fromCodePoint(code);
  }
  return text;
}

export function latin1(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
  return text;
}
