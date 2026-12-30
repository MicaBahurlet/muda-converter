import { ConversionError } from "../errors.js";

export function parseXml(source) {
  if (/<!DOCTYPE/i.test(source) || /<!ENTITY/i.test(source)) throw new ConversionError("invalid");
  const root = { name: "root", attrs: {}, children: [], text: "" };
  const stack = [root];
  let i = 0;
  while (i < source.length) {
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      if (end < 0) throw new ConversionError("invalid");
      i = end + 3;
      continue;
    }
    if (source.startsWith("<![CDATA[", i)) {
      const end = source.indexOf("]]>", i + 9);
      if (end < 0) throw new ConversionError("invalid");
      stack[stack.length - 1].children.push({ name: "#text", text: source.slice(i + 9, end), children: [] });
      i = end + 3;
      continue;
    }
    if (source[i] !== "<") {
      const next = source.indexOf("<", i);
      const text = decodeXml(source.slice(i, next < 0 ? source.length : next));
      stack[stack.length - 1].children.push({ name: "#text", text, children: [] });
      i = next < 0 ? source.length : next;
      continue;
    }
    if (source.startsWith("<?", i) || source.startsWith("<!", i)) {
      const end = source.indexOf(">", i + 2);
      if (end < 0) throw new ConversionError("invalid");
      i = end + 1;
      continue;
    }
    const close = source[i + 1] === "/";
    const end = source.indexOf(">", i + 1);
    if (end < 0) throw new ConversionError("invalid");
    const raw = source.slice(i + (close ? 2 : 1), end).trim();
    i = end + 1;
    if (close) {
      const name = localName(raw.split(/\s/)[0]);
      if (stack.length < 2 || stack[stack.length - 1].name !== name) throw new ConversionError("invalid");
      stack.pop();
      continue;
    }
    const selfClosing = raw.endsWith("/");
    const body = selfClosing ? raw.slice(0, -1).trim() : raw;
    const parts = body.split(/\s+/);
    const name = localName(parts[0]);
    const node = { name, attrs: parseAttrs(body.slice(parts[0].length)), children: [], text: "" };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  if (stack.length !== 1) throw new ConversionError("invalid");
  return root.children.find((node) => node.name !== "#text") || null;
}

export function localName(name) {
  const value = String(name || "");
  const cut = value.indexOf(":");
  return cut >= 0 ? value.slice(cut + 1) : value;
}

function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(source))) {
    attrs[localName(match[1])] = decodeXml(match[3] ?? match[4] ?? "");
    attrs[match[1]] = attrs[localName(match[1])];
  }
  return attrs;
}

function decodeXml(value) {
  return value.replace(/&(#x?[0-9A-Fa-f]+|[A-Za-z]+);/g, (all, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return all; }
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[body] ?? all;
  });
}

export function walk(node, visit) {
  visit(node);
  for (const child of node.children || []) walk(child, visit);
}
