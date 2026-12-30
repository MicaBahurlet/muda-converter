import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit, devices } from "playwright";
import { deflateSync } from "node:zlib";
import { writeDocx } from "../js/engines/docx.js";
import { writeRtf } from "../js/engines/rtf.js";

const root = join(fileURLToPath(new URL("..", import.meta.url)), "dist");
const prefix = "/muda-converter";
const matrixAll = process.env.MUDA_MATRIX === "all";
const requestedEngines = process.env.MUDA_ENGINES?.split(",").map((name) => name.trim()).filter(Boolean);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

function serve() {
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let relative = decodeURIComponent(url.pathname.slice(prefix.length)) || "/";
    if (relative.endsWith("/")) relative += "index.html";
    const file = normalize(join(root, relative));
    if (!url.pathname.startsWith(`${prefix}/`) || !file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

function png(width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x += 1) {
      const i = y * (width * 3 + 1) + 1 + x * 3;
      raw[i] = x < width / 2 ? 25 : 240;
      raw[i + 1] = 50;
      raw[i + 2] = x < width / 2 ? 230 : 30;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = crc32(body);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc, 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function rotatedPdf() {
  const stream = "1 0 0 rg\n10 15 20 60 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 120] /CropBox [10 15 50 75] /Rotate 90 /Resources << >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 5\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}

function simplePdf(pages) {
  let pdf = "%PDF-1.4\n";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>"];
  const kids = [];
  let next = 3;
  const pageObjects = [];
  for (let i = 0; i < pages; i += 1) {
    kids.push(`${next} 0 R`);
    const contentId = next + 1;
    pageObjects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 80 110] /Resources << >> /Contents ${contentId} 0 R >>`);
    const stream = "0.4 0.2 0.7 rg\n4 8 72 94 re f\n";
    pageObjects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    next += 2;
  }
  objects.push(`<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`, ...pageObjects);
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}

function textPdf(pages) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [] /Count 0 >>"];
  const kids = [];
  let next = 3;
  const pageObjects = [];
  const fontId = 3 + pages * 2;
  for (let i = 0; i < pages; i += 1) {
    kids.push(`${next} 0 R`);
    const contentId = next + 1;
    const stream = `BT /F1 18 Tf 72 720 Td (Pagina ${i + 1} de Muda con texto real) Tj ET\n`;
    pageObjects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageObjects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    next += 2;
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`;
  objects.push(...pageObjects, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}

function encryptedPdf() {
  return Buffer.from(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 20 20] >> endobj
4 0 obj << /Filter /Standard /V 1 /R 2 /O (owner) /U (user) /P -4 >> endobj
xref
0 5
trailer << /Size 5 /Root 1 0 R /Encrypt 4 0 R >>
startxref
0
%%EOF
`);
}

function tiff() {
  const header = Buffer.alloc(8);
  header.write("II", 0);
  header.writeUInt16LE(42, 2);
  header.writeUInt32LE(8, 4);
  const pixels = Buffer.from([255, 0, 0, 0, 0, 255]);
  const entries = [
    [256, 3, 1, 2],
    [257, 3, 1, 1],
    [258, 3, 3, 0],
    [259, 3, 1, 1],
    [262, 3, 1, 2],
    [273, 4, 1, 0],
    [277, 3, 1, 3],
    [278, 3, 1, 1],
    [279, 4, 1, 6],
  ];
  const ifdSize = 2 + entries.length * 12 + 4;
  const bitsOffset = 8 + ifdSize;
  const dataOffset = bitsOffset + 6;
  entries[2][3] = bitsOffset;
  entries[5][3] = dataOffset;
  const ifd = Buffer.alloc(ifdSize);
  ifd.writeUInt16LE(entries.length, 0);
  entries.forEach((entry, index) => {
    const o = 2 + index * 12;
    ifd.writeUInt16LE(entry[0], o);
    ifd.writeUInt16LE(entry[1], o + 2);
    ifd.writeUInt32LE(entry[2], o + 4);
    ifd.writeUInt32LE(entry[3], o + 8);
  });
  const bits = Buffer.alloc(6);
  bits.writeUInt16LE(8, 0);
  bits.writeUInt16LE(8, 2);
  bits.writeUInt16LE(8, 4);
  return Buffer.concat([header, ifd, bits, pixels]);
}

const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function realisticFixtures() {
  const folder = mkdtempSync(join(tmpdir(), "muda-real-"));
  const files = {};
  if (process.platform === "darwin") {
    const photoPng = join(folder, "foto.png");
    const photoJpg = join(folder, "foto.jpg");
    writeFileSync(photoPng, png(2400, 1600));
    execFileSync("sips", ["-s", "format", "jpeg", photoPng, "--out", photoJpg]);
    files.photo = { name: "foto.jpg", bytes: readFileSync(photoJpg), width: 2400, height: 1600 };
    const source = join(folder, "nota.txt");
    writeFileSync(source, "Informe de Muda\nSegunda línea con café y Ελληνικά.\n");
    const docx = join(folder, "nota.docx");
    const rtf = join(folder, "nota.rtf");
    execFileSync("textutil", ["-convert", "docx", "-output", docx, source]);
    execFileSync("textutil", ["-convert", "rtf", "-output", rtf, source]);
    files.docx = { name: "nota.docx", bytes: readFileSync(docx) };
    files.rtf = { name: "nota.rtf", bytes: readFileSync(rtf) };
    try {
      const generated = execFileSync("cupsfilter", ["-m", "application/pdf", source]);
      writeFileSync(join(folder, "informe.pdf"), generated);
      files.toolPdf = { name: "informe.pdf", bytes: generated };
    } catch {
      files.toolPdf = { name: "informe.pdf", bytes: textPdf(4) };
    }
  } else {
    files.photo = { name: "foto.png", bytes: png(2400, 1600), width: 2400, height: 1600 };
    files.docx = {
      name: "nota.docx",
      bytes: Buffer.from(writeDocx([{ text: "Informe de Muda\nSegunda línea con café y Ελληνικά.\n", bold: false, italic: false, size: 12 }])),
    };
    files.rtf = {
      name: "nota.rtf",
      bytes: Buffer.from(writeRtf([{ text: "Informe de Muda\nSegunda línea con café y Ελληνικά.\n", bold: false, italic: false, size: 12 }])),
    };
    files.toolPdf = { name: "informe.pdf", bytes: textPdf(4) };
  }
  if (!files.toolPdf || files.toolPdf.bytes.length < 200) files.toolPdf = { name: "informe.pdf", bytes: textPdf(4) };
  files.textPdf = { name: "texto.pdf", bytes: textPdf(4) };
  files.folder = folder;
  return files;
}

function verifyExternally(folder, outputs) {
  mkdirSync(folder, { recursive: true });
  const written = {};
  for (const output of outputs) {
    const path = join(folder, output.name);
    writeFileSync(path, output.bytes);
    written[output.name] = path;
  }
  for (const [name, path] of Object.entries(written)) {
    const kind = execFileSync("file", ["-b", path]).toString();
    if (name.endsWith(".png")) assert(/PNG/.test(kind), `file ${name}: ${kind}`);
    if (name.endsWith(".jpg") || name.endsWith(".jpeg")) assert(/JPEG/.test(kind), `file ${name}: ${kind}`);
    if (name.endsWith(".pdf")) assert(/PDF/.test(kind), `file ${name}: ${kind}`);
    if (name.endsWith(".heic")) assert(/HEIF|HEIC|ISO Media|JPEG/.test(kind) || readFileSync(path).subarray(4, 8).toString() === "ftyp", `file ${name}: ${kind}`);
    if (name.endsWith(".docx") || name.endsWith(".rtf") || name.endsWith(".txt")) {
      if (process.platform === "darwin") {
        const text = execFileSync("textutil", ["-convert", "txt", "-stdout", path]).toString();
        assert(text.trim().length > 0, `textutil empty ${name}`);
      }
    }
    if ((name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".heic")) && process.platform === "darwin") {
      const info = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]).toString();
      assert(/pixelWidth: \d+/.test(info), `sips ${name}: ${info}`);
    }
  }
  return written;
}

const engines = [
  {
    name: "chromium",
    launch: () => chromium.launch(),
    context: { locale: "es-ES", acceptDownloads: true },
    install: "#install-chrome",
    installText: /Chrome o Edge/,
    realistic: true,
  },
];

if (matrixAll) {
  engines.push(
    {
      name: "firefox",
      launch: () => firefox.launch({ timeout: 60000 }),
      context: { locale: "es-ES", acceptDownloads: true },
      install: "#install-firefox",
      installText: /Firefox/,
      realistic: true,
    },
    {
      name: "webkit",
      launch: () => webkit.launch(),
      context: { locale: "es-ES", acceptDownloads: true },
      install: "#install-safari",
      installText: /Safari de macOS|Añadir al Dock/,
      realistic: true,
    },
    {
      name: "iphone",
      launch: () => webkit.launch(),
      context: { ...devices["iPhone 13"], locale: "es-ES", acceptDownloads: true },
      install: "#install-ios",
      installText: /iPhone o iPad/,
      realistic: false,
    },
    {
      name: "android",
      launch: () => chromium.launch(),
      context: { ...devices["Pixel 7"], locale: "es-ES", acceptDownloads: true },
      install: "#install-android",
      installText: /Android/,
      realistic: false,
    },
  );
}

async function runEngine(engine, fixtures) {
  const { server, port } = await serve();
  const browser = await engine.launch();
  const context = await browser.newContext(engine.context);
  const page = await context.newPage();
  const remoteHits = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(`http://127.0.0.1:${port}/`)) remoteHits.push(url);
  });

  const convert = async (files, format, options = {}) => page.evaluate(async ({ files, format, options }) => {
    const decode = (b64) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return bytes;
    };
    const encode = (bytes) => {
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    };
    const prepared = files.map((file) => ({ name: file.name, bytes: decode(file.b64) }));
    const report = await window.__muda.convert(prepared, format, options);
    return {
      cancelled: report.cancelled,
      failures: report.failures,
      warnings: report.warnings || [],
      outputs: report.outputs.map((item) => ({
        name: item.name,
        mime: item.mime,
        b64: encode(item.bytes),
        size: item.bytes.length,
        missing: item.missing || [],
      })),
    };
  }, {
    files: files.map((file) => ({ name: file.name, b64: Buffer.from(file.bytes).toString("base64") })),
    format,
    options,
  });

  const inspectImage = async (b64) => page.evaluate(async (payload) => {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const result = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return result;
  }, b64);

  try {
    await page.goto(`http://127.0.0.1:${port}${prefix}/`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__muda?.capabilitiesReady, null, { timeout: 30000 });
    const capabilities = await page.evaluate(() => window.__muda.capabilities());
    assert(capabilities.heicDecode && capabilities.heicEncode, `${engine.name} HEIC WASM probe failed: ${JSON.stringify(capabilities)}`);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(overflow <= 1, `${engine.name} layout overflow ${overflow}`);

    const shape = png(40, 24);
    const heic = await convert([{ name: "shape.png", bytes: shape }], "heic");
    assert(!heic.failures.length, `${engine.name} png→heic failed ${JSON.stringify(heic.failures)}`);
    const heicBytes = Buffer.from(heic.outputs[0].b64, "base64");
    assert(heicBytes.subarray(4, 8).toString() === "ftyp", `${engine.name} HEIC output is not a real HEIF file`);
    const heicPng = await convert([{ name: "shape.heic", bytes: heicBytes }], "png");
    assert(!heicPng.failures.length, `${engine.name} heic→png failed ${JSON.stringify(heicPng.failures)}`);
    const heicSize = await inspectImage(heicPng.outputs[0].b64);
    assert(heicSize.width === 40 && heicSize.height === 24, `${engine.name} HEIC roundtrip size ${heicSize.width}x${heicSize.height}`);

    for (const [name, bytes] of [["shape.png", shape], ["pixel.webp", webp], ["shape.tiff", tiff()]]) {
      const report = await convert([{ name, bytes }], "png");
      assert(!report.failures.length, `${engine.name} ${name}→png failed ${JSON.stringify(report.failures)}`);
    }
    const jpegIn = await convert([{ name: "shape.png", bytes: shape }], "jpg");
    const jpegBack = await convert([{ name: "shape.jpg", bytes: Buffer.from(jpegIn.outputs[0].b64, "base64") }], "png");
    assert(!jpegBack.failures.length, `${engine.name} jpg→png failed ${JSON.stringify(jpegBack.failures)}`);

    if (process.platform === "darwin" && engine.name === "chromium") {
      const folder = mkdtempSync(join(tmpdir(), "muda-orient-"));
      const oriented = join(folder, "oriented.jpeg");
      execFileSync("swift", ["-e", `
import Foundation
import ImageIO
import UniformTypeIdentifiers
import CoreGraphics
let url = URL(fileURLWithPath: "${oriented}")
let ctx = CGContext(data: nil, width: 40, height: 24, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, ctx.makeImage()!, [kCGImagePropertyOrientation: 6] as CFDictionary)
precondition(CGImageDestinationFinalize(dest))
`]);
      const rotated = await convert([{ name: "oriented.jpeg", bytes: readFileSync(oriented) }], "png");
      const size = await inspectImage(rotated.outputs[0].b64);
      assert(size.width === 24 && size.height === 40, `${engine.name} EXIF orientation ${size.width}x${size.height}`);
      const appleFolder = mkdtempSync(join(tmpdir(), "muda-heic-"));
      const pngPath = join(appleFolder, "apple.png");
      const heicPath = join(appleFolder, "apple.heic");
      writeFileSync(pngPath, shape);
      execFileSync("sips", ["-s", "format", "heic", pngPath, "--out", heicPath]);
      const apple = await convert([{ name: "apple.heic", bytes: readFileSync(heicPath) }], "png");
      assert(!apple.failures.length, `${engine.name} Apple HEIC failed ${JSON.stringify(apple.failures)}`);
    }

    const pdf = simplePdf(3);
    const jpeg = await convert([{ name: "book.pdf", bytes: pdf }], "jpg");
    assert(jpeg.outputs.map((item) => item.name).join() === "book-muda-p001.jpg,book-muda-p002.jpg,book-muda-p003.jpg", jpeg.outputs.map((item) => item.name).join());
    for (const output of jpeg.outputs) {
      const size = await inspectImage(output.b64);
      assert(size.width === 160 && size.height === 220, `${engine.name} PDF page size ${size.width}x${size.height}`);
    }
    const rotated = await convert([{ name: "rotated.pdf", bytes: rotatedPdf() }], "png");
    const rotatedSize = await inspectImage(rotated.outputs[0].b64);
    assert(rotatedSize.width === 120 && rotatedSize.height === 80, `${engine.name} rotated PDF ${rotatedSize.width}x${rotatedSize.height}`);

    const combined = await convert([
      { name: "first.png", bytes: png(48, 32) },
      { name: "second.png", bytes: png(24, 40) },
    ], "pdf", { combine: true });
    assert(combined.outputs[0].name === "first-muda-combined.pdf", combined.outputs[0].name);

    const cancelled = await page.evaluate(async (payload) => {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const controller = new AbortController();
      const pending = window.__muda.convert([{ name: "book.pdf", bytes }], "png", {
        signal: controller.signal,
        progress(update) { if (update.page === 2) controller.abort(); },
      });
      const report = await pending;
      return { cancelled: report.cancelled, outputs: report.outputs.length, failures: report.failures };
    }, pdf.toString("base64"));
    assert(cancelled.cancelled && cancelled.outputs === 0, `${engine.name} cancel published partial pages ${JSON.stringify(cancelled)}`);

    const locked = await convert([{ name: "private.pdf", bytes: encryptedPdf() }], "png");
    assert(locked.failures[0]?.error === "passwordProtected", `${engine.name} encrypted PDF ${JSON.stringify(locked.failures)}`);

    const docs = [
      ["plain.txt", Buffer.from("Hola café\nSegunda línea")],
      ["page.html", Buffer.from("<html><h1>Hola caf&eacute;</h1><p>Segunda <b>línea</b></p></html>")],
      ["rich.rtf", Buffer.from(writeRtf([{ text: "Hola café\nSegunda línea", bold: false, italic: false, size: 12 }]))],
      ["office.docx", Buffer.from(writeDocx([
        { text: "Hola café", bold: true, italic: false, size: 15 },
        { text: "\nSegunda línea", bold: false, italic: false, size: 12 },
      ]))],
    ];
    for (const [name, bytes] of docs) {
      for (const format of ["pdf", "docx", "rtf", "txt"]) {
        const report = await convert([{ name, bytes }], format);
        assert(!report.failures.length, `${engine.name} ${name}→${format} ${JSON.stringify(report.failures)}`);
        if (format === "txt") {
          const textOut = Buffer.from(report.outputs[0].b64, "base64").toString();
          assert(textOut.includes("Hola café") && textOut.includes("Segunda línea"), `${engine.name} ${name} text ${textOut}`);
        }
      }
    }

    const unicode = await convert([{ name: "unicode.txt", bytes: Buffer.from("Café naïve Ελληνικά кириллица → ←") }], "pdf");
    assert(!unicode.failures.length, `${engine.name} unicode pdf ${JSON.stringify(unicode.failures)}`);
    assert(!unicode.warnings.length, `${engine.name} unicode warnings ${JSON.stringify(unicode.warnings)}`);
    const extracted = await page.evaluate(async (payload) => {
      const pdfjs = await import("./js/vendor/pdfjs/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "./js/vendor/pdfjs/pdf.worker.mjs";
      const bin = atob(payload);
      const data = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) data[i] = bin.charCodeAt(i);
      const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
      const page = await doc.getPage(1);
      const content = await page.getTextContent();
      const text = content.items.map((item) => item.str).join("");
      await doc.destroy();
      return text;
    }, unicode.outputs[0].b64);
    for (const piece of ["Café", "naïve", "Ελληνικά", "кириллица"]) {
      assert(extracted.includes(piece), `${engine.name} PDF lost ${piece}: ${extracted}`);
    }

    const html = Buffer.from(`<html><body><p>Hola <strong>desde</strong> Muda.</p><img src="https://example.invalid/x.png"><script src="https://example.invalid/x.js"></script></body></html>`);
    const plain = await convert([{ name: "offline.html", bytes: html }], "txt");
    const text = Buffer.from(plain.outputs[0].b64, "base64").toString();
    assert(text.includes("Hola desde Muda."), text);
    assert(remoteHits.length === 0, `${engine.name} unexpected remote requests: ${remoteHits.join(", ")}`);

    if (engine.realistic) {
      const photoHeic = await convert([{ name: fixtures.photo.name, bytes: fixtures.photo.bytes }], "heic");
      assert(!photoHeic.failures.length, `${engine.name} photo→heic ${JSON.stringify(photoHeic.failures)}`);
      const photoBack = await convert([{ name: "foto.heic", bytes: Buffer.from(photoHeic.outputs[0].b64, "base64") }], "jpg");
      assert(!photoBack.failures.length, `${engine.name} photo heic→jpg ${JSON.stringify(photoBack.failures)}`);
      const photoSize = await inspectImage(photoBack.outputs[0].b64);
      assert(photoSize.width === fixtures.photo.width && photoSize.height === fixtures.photo.height, `${engine.name} photo size ${photoSize.width}x${photoSize.height}`);

      const textPages = await convert([{ name: fixtures.textPdf.name, bytes: fixtures.textPdf.bytes }], "png");
      assert(textPages.outputs.length >= 4, `${engine.name} text PDF pages ${textPages.outputs.length}`);
      const toolPages = await convert([{ name: fixtures.toolPdf.name, bytes: fixtures.toolPdf.bytes }], "jpg");
      assert(!toolPages.failures.length && toolPages.outputs.length >= 1, `${engine.name} tool PDF ${JSON.stringify(toolPages.failures)}`);

      for (const source of [fixtures.docx, fixtures.rtf]) {
        const asPdf = await convert([{ name: source.name, bytes: source.bytes }], "pdf");
        const asTxt = await convert([{ name: source.name, bytes: source.bytes }], "txt");
        assert(!asPdf.failures.length && !asTxt.failures.length, `${engine.name} ${source.name} ${JSON.stringify(asPdf.failures.concat(asTxt.failures))}`);
        const converted = Buffer.from(asTxt.outputs[0].b64, "base64").toString();
        assert(converted.includes("Informe de Muda") && converted.includes("café"), `${engine.name} ${source.name} text ${converted}`);
      }

      if (engine.name === "chromium") {
        verifyExternally(join(fixtures.folder, "chromium-out"), [
          { name: photoHeic.outputs[0].name, bytes: Buffer.from(photoHeic.outputs[0].b64, "base64") },
          { name: photoBack.outputs[0].name, bytes: Buffer.from(photoBack.outputs[0].b64, "base64") },
          { name: textPages.outputs[0].name, bytes: Buffer.from(textPages.outputs[0].b64, "base64") },
          { name: unicode.outputs[0].name, bytes: Buffer.from(unicode.outputs[0].b64, "base64") },
        ]);
        const docxOut = await convert([{ name: "nota.txt", bytes: Buffer.from("Informe de Muda\nSegunda línea con café y Ελληνικά.\n") }], "docx");
        const rtfOut = await convert([{ name: "nota.txt", bytes: Buffer.from("Informe de Muda\nSegunda línea con café y Ελληνικά.\n") }], "rtf");
        verifyExternally(join(fixtures.folder, "chromium-docs"), [
          { name: docxOut.outputs[0].name, bytes: Buffer.from(docxOut.outputs[0].b64, "base64") },
          { name: rtfOut.outputs[0].name, bytes: Buffer.from(rtfOut.outputs[0].b64, "base64") },
        ]);
      }
    }

    await page.locator("#picker").setInputFiles({
      name: "descarga.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Hola descarga"),
    });
    await page.getByRole("button", { name: "PDF" }).click();
    await page.locator("#convert").click();
    const downloadPromise = page.waitForEvent("download", { timeout: 30000 });
    await page.getByRole("button", { name: /Descargar resultado|Descargar resultados/ }).click();
    const download = await downloadPromise;
    assert(download.suggestedFilename() === "descarga-muda.pdf", `${engine.name} download name ${download.suggestedFilename()}`);

    await page.locator("#help").click();
    const current = await page.locator(engine.install).getAttribute("aria-current");
    assert(current !== null, `${engine.name} install path ${engine.install} not highlighted`);
    await page.locator(engine.install).getByText(engine.installText).waitFor();
    const dialogOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(dialogOverflow <= 1, `${engine.name} dialog overflow ${dialogOverflow}`);
    await page.locator("#install-close").click();
    await page.locator("#lang").click();
    await page.getByRole("heading", { name: "Give your files a new form" }).waitFor();

    const sw = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return { scope: registration.scope, caches: await caches.keys() };
    });
    assert(sw.scope.endsWith("/muda-converter/"), `${engine.name} SW scope ${sw.scope}`);
    assert(sw.caches.every((key) => key.startsWith("muda-web-")), `${engine.name} SW caches ${sw.caches.join()}`);
    const manifest = await page.evaluate(async () => {
      const response = await fetch("./manifest.webmanifest");
      return response.json();
    });
    assert(manifest.id === "/muda-converter/" && manifest.scope === "/muda-converter/" && manifest.start_url === "/muda-converter/", `${engine.name} manifest ${JSON.stringify(manifest)}`);
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Give your files a new form" }).waitFor();
    await page.waitForFunction(() => window.__muda?.capabilitiesReady, null, { timeout: 30000 });
    const offlineHeic = await convert([{ name: "shape.png", bytes: shape }], "heic");
    assert(!offlineHeic.failures.length, `${engine.name} offline HEIC ${JSON.stringify(offlineHeic.failures)}`);
    const offlineEmoji = await convert([{ name: "emoji.txt", bytes: Buffer.from("Aviso 😀") }], "pdf");
    assert(!offlineEmoji.failures.length, `${engine.name} offline emoji ${JSON.stringify(offlineEmoji.failures)}`);
    const offlineCjk = await convert([{ name: "cjk.txt", bytes: Buffer.from("你好") }], "pdf");
    if (offlineCjk.failures.length) {
      assert(offlineCjk.failures[0]?.error === "fontUnavailable", `${engine.name} offline CJK ${JSON.stringify(offlineCjk.failures)}`);
    } else {
      const cjkText = await page.evaluate(async (payload) => {
        const pdfjs = await import("./js/vendor/pdfjs/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = "./js/vendor/pdfjs/pdf.worker.mjs";
        const bin = atob(payload);
        const data = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) data[i] = bin.charCodeAt(i);
        const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
        const page = await doc.getPage(1);
        const content = await page.getTextContent();
        const text = content.items.map((item) => item.str).join("");
        await doc.destroy();
        return text;
      }, offlineCjk.outputs[0].b64);
      assert(cjkText.includes("你好") || offlineCjk.outputs[0].missing?.length, `${engine.name} offline CJK silent loss ${cjkText}`);
    }

    console.log(`browser matrix ok ${engine.name}`, capabilities);
    return { name: engine.name, capabilities, ok: true };
  } finally {
    await browser.close();
    server.close();
  }
}

const fixtures = realisticFixtures();
const selected = requestedEngines ? engines.filter((engine) => requestedEngines.includes(engine.name)) : engines;
if (!selected.length) throw new Error(`No engines selected: ${requestedEngines}`);
const results = [];
for (const engine of selected) {
  results.push(await runEngine(engine, fixtures));
}
console.log("browser matrix complete", results.map((item) => item.name).join(", "));
