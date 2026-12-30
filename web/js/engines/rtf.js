import { ConversionError } from "../errors.js";
import { checkCancelled } from "../limits.js";
import { asBytes, latin1 } from "./text.js";
import { MAX_DOCUMENT } from "../limits.js";

export function parseRtf(bytes, signal) {
  const data = asBytes(bytes);
  if (data.byteLength > MAX_DOCUMENT) throw new ConversionError("tooLarge");
  if (!startsWithRtf(data)) throw new ConversionError("invalid");
  let last = data.length - 1;
  while (last >= 0 && [9, 10, 13, 32].includes(data[last])) last -= 1;
  if (data[last] !== 125) throw new ConversionError("invalid");
  const source = latin1(data);
  const runs = [];
  const stack = [{ bold: false, italic: false, size: 12, skip: false, uc: 1 }];
  let i = 0;
  const pushText = (text) => {
    const state = stack[stack.length - 1];
    if (!state.skip && text) runs.push({ text, bold: state.bold, italic: state.italic, size: state.size });
  };

  while (i < source.length) {
    checkCancelled(signal);
    const ch = source[i];
    if (ch === "{") {
      stack.push({ ...stack[stack.length - 1] });
      i += 1;
      continue;
    }
    if (ch === "}") {
      if (stack.length === 1) throw new ConversionError("invalid");
      stack.pop();
      i += 1;
      continue;
    }
    if (ch === "\\") {
      const next = source[i + 1];
      if (next === "\\" || next === "{" || next === "}") {
        pushText(next);
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = source.slice(i + 2, i + 4);
        if (!/^[0-9A-Fa-f]{2}$/.test(hex)) throw new ConversionError("invalid");
        pushText(decodeAnsi(parseInt(hex, 16)));
        i += 4;
        continue;
      }
      if (next === "*") {
        stack[stack.length - 1].skip = true;
        i += 2;
        continue;
      }
      const control = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(source.slice(i));
      if (!control) {
        i += 2;
        continue;
      }
      const word = control[1];
      const arg = control[2] == null ? null : Number(control[2]);
      i += control[0].length;
      const state = stack[stack.length - 1];
      if (DESTINATIONS.has(word)) state.skip = true;
      else if (word === "b") state.bold = arg !== 0;
      else if (word === "i") state.italic = arg !== 0;
      else if (word === "fs" && arg != null) state.size = Math.min(72, Math.max(6, arg / 2));
      else if (word === "par" || word === "line") pushText("\n");
      else if (word === "tab") pushText("\t");
      else if (word === "uc" && arg != null) state.uc = arg;
      else if (word === "u" && arg != null) {
        const code = arg < 0 ? arg + 65536 : arg;
        pushText(String.fromCharCode(code));
        i = skipAnsiFallback(source, i, state.uc);
      }
      continue;
    }
    if (ch !== "\r" && ch !== "\n") pushText(ch);
    i += 1;
  }
  if (stack.length !== 1) throw new ConversionError("invalid");
  return mergeRuns(runs);
}

export function writeRtf(runs) {
  let body = "{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Helvetica;}}\\f0 ";
  for (const run of runs) {
    if (run.bold) body += "\\b ";
    if (run.italic) body += "\\i ";
    if (run.size && run.size !== 12) body += `\\fs${Math.round(run.size * 2)} `;
    body += escapeRtf(run.text);
    if (run.size && run.size !== 12) body += "\\fs24 ";
    if (run.italic) body += "\\i0 ";
    if (run.bold) body += "\\b0 ";
  }
  return new TextEncoder().encode(`${body}}`);
}

function startsWithRtf(bytes) {
  return bytes[0] === 0x7b && bytes[1] === 0x5c && bytes[2] === 0x72 && bytes[3] === 0x74 && bytes[4] === 0x66;
}

function skipAnsiFallback(source, index, count) {
  let i = index;
  let left = count;
  while (left > 0 && i < source.length) {
    if (source[i] === "\\" && source[i + 1] === "'") {
      i += 4;
      left -= 1;
    } else if (source[i] === "\\" || source[i] === "{" || source[i] === "}") break;
    else {
      i += 1;
      left -= 1;
    }
  }
  return i;
}

function decodeAnsi(code) {
  return new TextDecoder("windows-1252").decode(Uint8Array.of(code));
}

function escapeRtf(text) {
  let out = "";
  for (const ch of text) {
    if (ch === "\\" || ch === "{" || ch === "}") out += `\\${ch}`;
    else if (ch === "\n") out += "\\par ";
    else if (ch === "\t") out += "\\tab ";
    else if (ch.charCodeAt(0) > 127) out += `\\u${ch.charCodeAt(0)}?`;
    else out += ch;
  }
  return out;
}

function mergeRuns(runs) {
  const merged = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && last.bold === run.bold && last.italic === run.italic && last.size === run.size) last.text += run.text;
    else merged.push({ ...run });
  }
  return merged;
}

const DESTINATIONS = new Set([
  "fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "header", "footer",
  "headerl", "headerr", "footerl", "footerr", "footnote", "annotation", "xe", "tc",
  "rxe", "xmlnstbl", "listtable", "listoverridetable", "revtbl", "rsidtbl", "generator",
]);
