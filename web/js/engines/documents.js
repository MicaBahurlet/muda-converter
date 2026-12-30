import { PDFDocument, rgb } from "../vendor/pdf-lib.js";
import fontkit from "../vendor/fontkit.js";
import { ConversionError } from "../errors.js";
import { checkCancelled } from "../limits.js";
import { parseDocx, writeDocx } from "./docx.js";
import { loadFallbackFont, loadPrimaryFonts, needsCjk, needsEmoji } from "./fonts.js";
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
  if (output === "txt") return { bytes: new TextEncoder().encode(runsToText(runs)), missing: [] };
  if (output === "rtf") return { bytes: writeRtf(runs), missing: [] };
  if (output === "docx") return { bytes: writeDocx(runs), missing: [] };
  if (output === "pdf") return writeTextPdf(runs, signal, progress);
  throw new ConversionError("unsupported");
}

async function writeTextPdf(runs, signal, progress) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const primary = await loadPrimaryFonts();
  const faces = {
    regular: await embed(pdf, primary.regular),
    bold: await embed(pdf, primary.bold),
    italic: await embed(pdf, primary.italic),
    boldItalic: await embed(pdf, primary.boldItalic),
    symbols: await embed(pdf, primary.symbols),
  };
  const text = runsToText(runs);
  if (needsCjk(text)) faces.cjk = await embed(pdf, await loadFallbackFont("cjk"));
  if (needsEmoji(text)) faces.emoji = await embed(pdf, await loadFallbackFont("emoji"));

  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;
  let pageIndex = 1;
  const missing = new Set();
  progress?.(pageIndex, 0);

  const ensure = (size) => {
    if (y - size < margin) {
      checkCancelled(signal);
      page = pdf.addPage([pageWidth, pageHeight]);
      pageIndex += 1;
      y = pageHeight - margin;
      progress?.(pageIndex, 0);
    }
  };

  const paragraphs = text.length ? splitLines(runs) : [[]];
  for (const line of paragraphs) {
    const wrapped = wrapLine(line, faces, maxWidth, missing);
    for (const visual of wrapped) {
      const size = Math.max(12, ...visual.map((run) => run.size || 12));
      const leading = size * 1.25;
      ensure(leading);
      let x = margin;
      for (const piece of visual) {
        page.drawText(piece.text, {
          x,
          y: y - (piece.size || 12),
          size: piece.size || 12,
          font: piece.font,
          color: rgb(0, 0, 0),
        });
        x += piece.font.widthOfTextAtSize(piece.text, piece.size || 12);
      }
      y -= leading;
    }
  }
  checkCancelled(signal);
  return { bytes: await pdf.save(), missing: [...missing] };
}

async function embed(pdf, bytes) {
  const font = await pdf.embedFont(bytes, { subset: true });
  font.__mudaBytes = bytes;
  font.__mudaKit = fontkit.create(bytes);
  return font;
}

function faceFor(run, faces) {
  if (run.bold && run.italic) return faces.boldItalic;
  if (run.bold) return faces.bold;
  if (run.italic) return faces.italic;
  return faces.regular;
}

function glyphFont(char, preferred, faces) {
  const code = char.codePointAt(0);
  const candidates = [preferred, faces.symbols, faces.regular, faces.cjk, faces.emoji].filter(Boolean);
  for (const font of candidates) {
    if (font.__mudaKit.hasGlyphForCodePoint(code)) return font;
  }
  return null;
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

function wrapLine(line, faces, maxWidth, missing) {
  if (!line.length) return [[]];
  const visual = [[]];
  let width = 0;
  for (const run of line) {
    const preferred = faceFor(run, faces);
    const words = run.text.split(/(\s+)/);
    for (const word of words) {
      const pieces = shapeWord(word, run, preferred, faces, missing);
      const wordWidth = pieces.reduce((sum, piece) => sum + piece.font.widthOfTextAtSize(piece.text, piece.size || 12), 0);
      if (width + wordWidth > maxWidth && width > 0 && word.trim()) {
        visual.push([]);
        width = 0;
      }
      visual[visual.length - 1].push(...pieces);
      width += wordWidth;
    }
  }
  return visual;
}

function shapeWord(word, run, preferred, faces, missing) {
  const pieces = [];
  for (const char of word) {
    if (char === "\t") {
      pieces.push({ text: " ", size: run.size, font: preferred });
      continue;
    }
    const font = glyphFont(char, preferred, faces);
    if (!font) {
      missing.add(char);
      const fallback = faces.symbols.__mudaKit.hasGlyphForCodePoint(0x25a1) ? faces.symbols : preferred;
      const mark = fallback.__mudaKit.hasGlyphForCodePoint(0x25a1) ? "□" : "?";
      appendPiece(pieces, { text: mark, size: run.size, font: fallback });
      continue;
    }
    appendPiece(pieces, { text: char, size: run.size, font });
  }
  return pieces;
}

function appendPiece(pieces, piece) {
  const last = pieces[pieces.length - 1];
  if (last && last.font === piece.font && last.size === piece.size) last.text += piece.text;
  else pieces.push({ ...piece });
}
