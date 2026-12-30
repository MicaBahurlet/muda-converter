import { detectCapabilities } from "./capabilities.js";
import { ConversionError, errorCode } from "./errors.js";
import { canCombine, commonOutputs, inputFormat, isImage, mimeFor, outputsFor } from "./formats.js";
import { checkCancelled } from "./limits.js";
import { pageName, resultName, uniqueNames } from "./names.js";
import { readRuns, writeDocument } from "./engines/documents.js";
import { decodeImage, encodeImage } from "./engines/images.js";
import { imagesToPdf, pdfToImages } from "./engines/pdf.js";

export async function convertBatch(files, output, options = {}) {
  const signal = options.signal;
  const progress = options.progress || (() => {});
  const capabilities = options.capabilities || await detectCapabilities();
  const names = files.map((file) => file.name);
  const allowed = commonOutputs(names, capabilities.imageEncoders);
  if (!allowed.includes(output)) throw new ConversionError("unsupported");

  const report = { outputs: [], failures: [], warnings: [], cancelled: false };
  if (options.combine && canCombine(names, output)) {
    try {
      checkCancelled(signal);
      const bytes = await imagesToPdf(files, signal, (index, total) => {
        progress({ source: files[index]?.name || files[0].name, completed: index, total, page: null, pageCount: null });
      });
      report.outputs.push({ name: resultName(files[0].name, "pdf", true), mime: mimeFor("pdf"), bytes });
      progress({ source: files[files.length - 1].name, completed: files.length, total: files.length, page: null, pageCount: null });
    } catch (error) {
      if (errorCode(error) === "cancelled") report.cancelled = true;
      else report.failures.push({ sources: files.map((file) => file.name), error: errorCode(error) });
    }
    report.outputs = renameOutputs(report.outputs);
    return report;
  }

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const update = (page, pageCount) => progress({
      source: file.name, completed: index, total: files.length, page: page ?? null, pageCount: pageCount ?? null,
    });
    try {
      checkCancelled(signal);
      update();
      const produced = await convertOne(file, output, capabilities, signal, update);
      report.outputs.push(...produced);
      for (const item of produced) {
        if (item.missing?.length) report.warnings.push({ source: file.name, missing: item.missing });
      }
      progress({ source: file.name, completed: index + 1, total: files.length, page: null, pageCount: null });
    } catch (error) {
      if (errorCode(error) === "cancelled") {
        report.cancelled = true;
        break;
      }
      report.failures.push({ sources: [file.name], error: errorCode(error) });
      progress({ source: file.name, completed: index + 1, total: files.length, page: null, pageCount: null });
    }
  }
  report.outputs = renameOutputs(report.outputs);
  return report;
}

async function convertOne(file, output, capabilities, signal, update) {
  const input = inputFormat(file.name);
  if (!input || !outputsFor(input, capabilities.imageEncoders).includes(output)) throw new ConversionError("unsupported");
  if (input === "heic" && !capabilities.heicDecode) throw new ConversionError("unsupported");
  if (input === "pdf") {
    const pages = await pdfToImages(file.bytes, output, signal, update);
    return pages.map((bytes, index) => ({
      name: pageName(file.name, index + 1, output),
      mime: mimeFor(output),
      bytes,
    }));
  }
  if (isImage(input)) {
    if (output === "pdf") {
      const bytes = await imagesToPdf([file], signal, () => {});
      return [{ name: resultName(file.name, "pdf"), mime: mimeFor("pdf"), bytes }];
    }
    const image = await decodeImage(file.bytes, input, signal);
    const bytes = await encodeImage(image, output, signal);
    return [{ name: resultName(file.name, output), mime: mimeFor(output), bytes }];
  }
  const runs = readRuns(file.bytes, input, signal);
  const written = await writeDocument(runs, output, signal, update);
  return [{
    name: resultName(file.name, output),
    mime: mimeFor(output),
    bytes: written.bytes,
    missing: written.missing || [],
  }];
}

function renameOutputs(outputs) {
  const names = uniqueNames(outputs.map((item) => item.name));
  return outputs.map((item, index) => ({ ...item, name: names[index] }));
}
