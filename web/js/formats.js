export const OUTPUTS = ["png", "jpg", "heic", "pdf", "docx", "rtf", "txt"];
export const INPUT_EXTENSIONS = ["png", "jpg", "jpeg", "heic", "tiff", "tif", "webp", "pdf", "docx", "rtf", "txt", "html", "htm"];

const IMAGE_INPUTS = new Set(["png", "jpg", "heic", "tiff", "webp"]);
const DOCUMENT_INPUTS = new Set(["docx", "rtf", "txt", "html"]);

export function inputFormat(name) {
  const ext = String(name || "").split(".").pop()?.toLowerCase();
  if (ext === "jpeg") return "jpg";
  if (ext === "tif") return "tiff";
  if (ext === "htm") return "html";
  return INPUT_EXTENSIONS.includes(ext) ? ext : null;
}

export function isImage(format) {
  return IMAGE_INPUTS.has(format);
}

export function outputsFor(format, imageEncoders) {
  const encoders = new Set(imageEncoders);
  if (format === "pdf") return OUTPUTS.filter((item) => (item === "png" || item === "jpg") && encoders.has(item));
  if (DOCUMENT_INPUTS.has(format)) return ["pdf", "docx", "rtf", "txt"];
  if (IMAGE_INPUTS.has(format)) return OUTPUTS.filter((item) => item === "pdf" || encoders.has(item));
  return [];
}

export function commonOutputs(names, imageEncoders) {
  if (!names.length) return [];
  const first = inputFormat(names[0]);
  if (!first) return [];
  let options = new Set(outputsFor(first, imageEncoders));
  for (const name of names.slice(1)) {
    const format = inputFormat(name);
    const next = new Set(outputsFor(format, imageEncoders));
    options = new Set([...options].filter((item) => next.has(item)));
  }
  return OUTPUTS.filter((item) => options.has(item));
}

export function canCombine(names, format) {
  return format === "pdf" && names.length > 1 && names.every((name) => isImage(inputFormat(name)));
}

export function mimeFor(format) {
  return {
    png: "image/png",
    jpg: "image/jpeg",
    heic: "image/heic",
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    rtf: "application/rtf",
    txt: "text/plain;charset=utf-8",
  }[format] || "application/octet-stream";
}
