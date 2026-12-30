import { PDFDocument, StandardFonts, rgb } from "../vendor/pdf-lib.js";
import { ConversionError } from "../errors.js";
import { checkCancelled } from "../limits.js";
import { parseDocx, writeDocx } from "./docx.js";
import { parseHtml } from "./html.js";
import { parseRtf, writeRtf } from "./rtf.js";
import { decodePlainText, readDocumentBytes } from "./text.js";

export function readRuns(bytes, input, signal) {
  if (input === "docx") return parseDocx(bytes, signal);
  if (input === "rtf") return parseRtf(bytes, signal);
  if (input === "html") return parseHtml(bytes, signal);
  if (input === "txt") {
    const text = decodePlainText(readDocumentBytes(bytes));
    return text ? [{ text, bold: false, italic: false, size: 12 }] : [];
  }
  throw new ConversionError("unsupported");
}

export function runsToText(runs) {
  return runs.map((run) => run.text).join("");
}

export async function writeDocument(runs, output, signal, progress) {
  checkCancelled(signal);
  if (output === "txt") return new TextEncoder().encode(runsToText(runs));
  if (output === "rtf") return writeRtf(runs);
  if (output === "docx") return writeDocx(runs);
  if (output === "pdf") return writeTextPdf(runs, signal, progress);
  throw new ConversionError("unsupported");
}

async function writeTextPdf(runs, signal, progress) {
  const pdf = await PDFDocument.create();
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await pdf.embedFont(StandardFonts.HelveticaBoldOblique),
  };
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;
  let pageIndex = 1;
  progress?.(pageIndex, 0);

  const fontFor = (run) => {
    if (run.bold && run.italic) return fonts.boldItalic;
    if (run.bold) return fonts.bold;
    if (run.italic) return fonts.italic;
    return fonts.regular;
  };

  const ensure = (size) => {
    if (y - size < margin) {
      checkCancelled(signal);
      page = pdf.addPage([pageWidth, pageHeight]);
      pageIndex += 1;
      y = pageHeight - margin;
      progress?.(pageIndex, 0);
    }
  };

  const paragraphs = runsToText(runs).length ? splitLines(runs) : [[]];
  for (const line of paragraphs) {
    const wrapped = wrapLine(line, fonts, maxWidth);
    for (const visual of wrapped) {
      const size = Math.max(12, ...visual.map((run) => run.size || 12));
      const leading = size * 1.25;
      ensure(leading);
      let x = margin;
      for (const run of visual) {
        const font = fontFor(run);
        const text = sanitizeWinAnsi(run.text);
        page.drawText(text, { x, y: y - size, size: run.size || 12, font, color: rgb(0, 0, 0) });
        x += font.widthOfTextAtSize(text, run.size || 12);
      }
      y -= leading;
    }
  }
  checkCancelled(signal);
  return pdf.save();
}

function splitLines(runs) {
  const lines = [[]];
  for (const run of runs) {
    const parts = run.text.split("\n");
    parts.forEach((part, index) => {
      if (part) lines[lines.length - 1].push({ ...run, text: part });
      if (index < parts.length - 1) lines.push([]);
    });
  }
  return lines;
}

function wrapLine(line, fonts, maxWidth) {
  if (!line.length) return [[]];
  const visual = [[]];
  let width = 0;
  const fontFor = (run) => {
    if (run.bold && run.italic) return fonts.boldItalic;
    if (run.bold) return fonts.bold;
    if (run.italic) return fonts.italic;
    return fonts.regular;
  };
  for (const run of line) {
    const words = run.text.split(/(\s+)/);
    for (const word of words) {
      const piece = { ...run, text: word };
      const w = fontFor(run).widthOfTextAtSize(sanitizeWinAnsi(word), run.size || 12);
      if (width + w > maxWidth && width > 0 && word.trim()) {
        visual.push([]);
        width = 0;
      }
      visual[visual.length - 1].push(piece);
      width += w;
    }
  }
  return visual;
}

function sanitizeWinAnsi(text) {
  return [...text].map((ch) => {
    const code = ch.charCodeAt(0);
    if (code === 9) return " ";
    if (code >= 32 && code <= 126) return ch;
    if ("ÁÉÍÓÚÜÑáéíóúüñ¿¡ªº°€".includes(ch) || (code >= 160 && code <= 255)) return ch;
    return "?";
  }).join("");
}
