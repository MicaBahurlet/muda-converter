import { ConversionError } from "../errors.js";
import { checkCancelled } from "../limits.js";
import { decodePlainText, readDocumentBytes } from "./text.js";

const BLOCKS = new Set(["address", "article", "aside", "blockquote", "div", "dl", "dt", "dd", "figure",
  "figcaption", "footer", "header", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li",
  "main", "ol", "p", "pre", "section", "table", "tr", "td", "th", "ul"]);
const IGNORED = new Set(["head", "script", "style", "iframe", "frame", "noscript", "template",
  "object", "embed", "svg", "math", "canvas", "audio", "video"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

export function parseHtml(bytes, signal) {
  const data = readDocumentBytes(bytes);
  if (!data.length) return [];
  const source = decodeHtml(data);
  const tokens = tokenize(source);
  const runs = [];
  let pendingSpace = false;
  let pendingBreaks = 0;
  const style = { bold: false, italic: false, size: 12 };

  const append = (value, current) => {
    if (!value) return;
    if (pendingBreaks > 0 && runs.length) runs.push({ text: "\n".repeat(pendingBreaks), bold: false, italic: false, size: 12 });
    else if (pendingSpace && runs.length) runs.push({ text: " ", ...current });
    pendingSpace = false;
    pendingBreaks = 0;
    runs.push({ text: value, ...current });
  };

  const walk = (nodes, current, preformatted) => {
    for (const node of nodes) {
      checkCancelled(signal);
      if (node.type === "text") {
        if (preformatted) append(node.value, current);
        else {
          const collapsible = /[ \t\n\r\f]/;
          const parts = node.value.split(/[ \t\n\r\f]+/).filter(Boolean);
          if (collapsible.test(node.value[0] || "")) pendingSpace = true;
          for (const part of parts) {
            append(part, current);
            pendingSpace = true;
          }
          if (node.value) pendingSpace = collapsible.test(node.value[node.value.length - 1]);
        }
        continue;
      }
      const tag = node.tag;
      if (IGNORED.has(tag) || node.attrs.hidden != null) continue;
      if (tag === "br") {
        pendingBreaks += 1;
        pendingSpace = false;
        continue;
      }
      const next = { ...current };
      if (BLOCKS.has(tag)) {
        pendingBreaks = Math.max(1, pendingBreaks);
        pendingSpace = false;
      }
      if (tag === "b" || tag === "strong" || tag === "th") next.bold = true;
      if (tag === "em" || tag === "i") next.italic = true;
      if (/^h[1-6]$/.test(tag)) {
        next.bold = true;
        next.size = tag === "h1" ? 22 : tag === "h2" ? 18 : 14;
      }
      if (tag === "li") append("• ", next);
      walk(node.children, next, preformatted || tag === "pre");
      if (BLOCKS.has(tag)) {
        pendingBreaks = Math.max(1, pendingBreaks);
        pendingSpace = false;
      }
    }
  };

  walk(tokens, style, false);
  return runs;
}

function decodeHtml(bytes) {
  try {
    return decodePlainText(bytes);
  } catch (error) {
    if (error.code === "tooLarge") throw error;
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function tokenize(source) {
  const root = { type: "element", tag: "root", attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  while (i < source.length) {
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (source[i] !== "<") {
      const next = source.indexOf("<", i);
      const value = decodeEntities(source.slice(i, next < 0 ? source.length : next));
      stack[stack.length - 1].children.push({ type: "text", value });
      i = next < 0 ? source.length : next;
      continue;
    }
    if (source.startsWith("<!", i) || source.startsWith("<?", i)) {
      const end = source.indexOf(">", i + 2);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    const close = source[i + 1] === "/";
    const start = i + (close ? 2 : 1);
    const match = /^([A-Za-z][A-Za-z0-9:-]*)/.exec(source.slice(start));
    if (!match) {
      stack[stack.length - 1].children.push({ type: "text", value: "<" });
      i += 1;
      continue;
    }
    const tag = match[1].toLowerCase();
    let cursor = start + match[1].length;
    const attrs = {};
    while (cursor < source.length && source[cursor] !== ">") {
      while (/\s/.test(source[cursor] || "")) cursor += 1;
      if (source[cursor] === ">" || source[cursor] === "/") break;
      const attr = /^([^\s=/>]+)/.exec(source.slice(cursor));
      if (!attr) break;
      const name = attr[1].toLowerCase();
      cursor += attr[1].length;
      while (/\s/.test(source[cursor] || "")) cursor += 1;
      let value = "";
      if (source[cursor] === "=") {
        cursor += 1;
        while (/\s/.test(source[cursor] || "")) cursor += 1;
        const quote = source[cursor];
        if (quote === '"' || quote === "'") {
          const end = source.indexOf(quote, cursor + 1);
          value = source.slice(cursor + 1, end < 0 ? source.length : end);
          cursor = end < 0 ? source.length : end + 1;
        } else {
          const raw = /^[^\s>]+/.exec(source.slice(cursor));
          value = raw ? raw[0] : "";
          cursor += value.length;
        }
      }
      attrs[name] = decodeEntities(value);
    }
    const end = source.indexOf(">", cursor);
    i = end < 0 ? source.length : end + 1;
    if (close) {
      for (let s = stack.length - 1; s > 0; s -= 1) {
        if (stack[s].tag === tag) {
          stack.length = s;
          break;
        }
      }
      continue;
    }
    const node = { type: "element", tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(tag) && source[end - 1] !== "/") stack.push(node);
    if (tag === "script" || tag === "style") {
      const closer = new RegExp(`</${tag}\\s*>`, "i");
      const rest = source.slice(i);
      const found = closer.exec(rest);
      i = found ? i + found.index + found[0].length : source.length;
      stack.pop();
    }
  }
  return root.children;
}

function decodeEntities(value) {
  return value.replace(/&(#x?[0-9A-Fa-f]+|[A-Za-z][A-Za-z0-9]+);/g, (all, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code)) return all;
      try { return String.fromCodePoint(code); } catch { return all; }
    }
    return ENTITIES[body] ?? all;
  });
}

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  eacute: "é", Eacute: "É", aacute: "á", iacute: "í", oacute: "ó", uacute: "ú",
  ntilde: "ñ", Ntilde: "Ñ", uuml: "ü", copy: "©",
};
