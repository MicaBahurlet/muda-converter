import { unzipSync, zipSync, strFromU8, strToU8 } from "../vendor/fflate.js";
import { ConversionError } from "../errors.js";
import { MAX_ARCHIVE, MAX_DOCUMENT, checkCancelled } from "../limits.js";
import { asBytes, startsWith } from "./text.js";
import { parseXml } from "./xml.js";

const WORD_NS = new Set([
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
]);

export function extractDocumentXml(bytes) {
  const data = asBytes(bytes);
  if (data.byteLength > MAX_ARCHIVE) throw new ConversionError("tooLarge");
  if (startsWith(data, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    if (containsUtf16(data, "EncryptedPackage")) throw new ConversionError("passwordProtected");
    throw new ConversionError("invalid");
  }
  if (!startsWith(data, [0x50, 0x4b, 0x03, 0x04])) throw new ConversionError("invalid");
  if (zipEncrypted(data)) throw new ConversionError("passwordProtected");
  let files;
  try {
    files = unzipSync(data, {
      filter(file) {
        return file.name === "word/document.xml";
      },
    });
  } catch (error) {
    if (String(error?.message || error).toLowerCase().includes("password") || zipEncrypted(data)) {
      throw new ConversionError("passwordProtected");
    }
    throw new ConversionError("invalid");
  }
  const xml = files["word/document.xml"];
  if (!xml?.length) throw new ConversionError("invalid");
  if (xml.byteLength > MAX_DOCUMENT) throw new ConversionError("tooLarge");
  return xml;
}

export function parseDocx(bytes, signal) {
  const xml = strFromU8(extractDocumentXml(bytes));
  const root = parseXml(xml);
  if (!root || root.name !== "document") throw new ConversionError("invalid");
  const ns = root.attrs.xmlns || root.attrs["xmlns:w"] || findWordNamespace(xml);
  if (ns && !WORD_NS.has(ns) && !xml.includes("wordprocessingml")) throw new ConversionError("invalid");
  const runs = [];
  let sawBody = false;
  let paragraphs = 0;

  const visit = (node, style) => {
    checkCancelled(signal);
    if (!node || node.name === "#text") return;
    let next = { ...style };
    switch (node.name) {
      case "body":
        sawBody = true;
        break;
      case "p":
        if (paragraphs > 0) runs.push({ text: "\n", ...style });
        paragraphs += 1;
        break;
      case "t":
        runs.push({ text: textContent(node), ...style });
        return;
      case "tab":
        runs.push({ text: "\t", ...style });
        return;
      case "br":
      case "cr":
        runs.push({ text: "\n", ...style });
        return;
      case "r":
        next = runStyle(node, style);
        break;
      case "document":
      case "tbl":
      case "tr":
      case "tc":
      case "hyperlink":
      case "sdt":
      case "sdtContent":
      case "ins":
      case "smartTag":
        break;
      default:
        return;
    }
    for (const child of node.children) visit(child, next);
  };

  visit(root, { bold: false, italic: false, size: 12 });
  if (!sawBody) throw new ConversionError("invalid");
  return runs;
}

export function writeDocx(runs) {
  const paragraphs = splitParagraphs(runs).map((paragraph) => {
    const content = paragraph.map((run) => {
      const props = [];
      if (run.bold) props.push("<w:b/>");
      if (run.italic) props.push("<w:i/>");
      if (run.size && run.size !== 12) props.push(`<w:sz w:val="${Math.round(run.size * 2)}"/>`);
      const rPr = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(run.text)}</w:t></w:r>`;
    }).join("");
    return `<w:p>${content}</w:p>`;
  }).join("");
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`;
  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`),
    "word/document.xml": strToU8(document),
  };
  return zipSync(files, { level: 6 });
}

function zipEncrypted(bytes) {
  for (let i = 0; i < bytes.length - 8; i += 1) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && (bytes[i + 2] === 0x03 || bytes[i + 2] === 0x01) && (bytes[i + 3] === 0x04 || bytes[i + 3] === 0x02)) {
      const flagOffset = bytes[i + 2] === 0x03 ? i + 6 : i + 8;
      const flags = bytes[flagOffset] | (bytes[flagOffset + 1] << 8);
      if (flags & 1) return true;
    }
  }
  return false;
}

function containsUtf16(bytes, text) {
  const needle = [];
  for (const ch of text) {
    needle.push(ch.charCodeAt(0) & 255, ch.charCodeAt(0) >> 8);
  }
  outer: for (let i = 0; i <= bytes.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

function findWordNamespace(xml) {
  const match = /xmlns:w="([^"]+)"/.exec(xml);
  return match?.[1] || "";
}

function runStyle(node, style) {
  const next = { ...style };
  const props = node.children.find((child) => child.name === "rPr");
  if (!props) return next;
  for (const attr of props.children) {
    const value = attr.attrs.val;
    if (attr.name === "b") next.bold = value !== "0" && value !== "false" && value !== "off";
    if (attr.name === "i") next.italic = value !== "0" && value !== "false" && value !== "off";
    if (attr.name === "sz") {
      const half = Number(value);
      if (half >= 12 && half <= 144) next.size = half / 2;
    }
  }
  return next;
}

function textContent(node) {
  return (node.children || []).map((child) => (child.name === "#text" ? child.text : textContent(child))).join("");
}

function splitParagraphs(runs) {
  const paragraphs = [[]];
  for (const run of runs) {
    const parts = run.text.split("\n");
    parts.forEach((part, index) => {
      if (part) paragraphs[paragraphs.length - 1].push({ ...run, text: part });
      if (index < parts.length - 1) paragraphs.push([]);
    });
  }
  return paragraphs.length ? paragraphs : [[]];
}

function escapeXml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
