import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { deflateSync } from "node:zlib";
import { writeDocx } from "../js/engines/docx.js";
import { writeRtf } from "../js/engines/rtf.js";

const root = join(fileURLToPath(new URL("..", import.meta.url)), "dist");
const prefix = "/muda-converter";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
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
  // Uncompressed 2x1 RGB TIFF, little endian.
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

const { server, port } = await serve();
const browser = await chromium.launch();
  const page = await browser.newPage({ locale: "es-ES" });
const remoteHits = [];
page.on("request", (request) => {
  const url = request.url();
  if (!url.startsWith(`http://127.0.0.1:${port}/`)) remoteHits.push(url);
});

try {
  await page.goto(`http://127.0.0.1:${port}${prefix}/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__muda && window.__muda.capabilities().imageEncoders);
  const capabilities = await page.evaluate(() => window.__muda.capabilities());
  assert(capabilities.heicDecode && capabilities.heicEncode, `HEIC WASM probe failed: ${JSON.stringify(capabilities)}`);

  const convert = async (files, format, options = {}) => page.evaluate(async ({ files, format, options }) => {
    const prepared = files.map((file) => ({ name: file.name, bytes: Uint8Array.from(atob(file.b64), (c) => c.charCodeAt(0)) }));
    const report = await window.__muda.convert(prepared, format, options);
    return {
      cancelled: report.cancelled,
      failures: report.failures,
      outputs: report.outputs.map((item) => ({
        name: item.name,
        mime: item.mime,
        b64: btoa(String.fromCharCode(...item.bytes)),
        size: item.bytes.length,
      })),
    };
  }, {
    files: files.map((file) => ({ name: file.name, b64: Buffer.from(file.bytes).toString("base64") })),
    format,
    options,
  });

  const inspectImage = async (b64) => page.evaluate(async (payload) => {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const result = { width: bitmap.width, height: bitmap.height, type: bytes[0] };
    bitmap.close();
    return result;
  }, b64);

  const shape = png(40, 24);
  const heic = await convert([{ name: "shape.png", bytes: shape }], "heic");
  assert(!heic.failures.length, `png→heic failed ${JSON.stringify(heic.failures)}`);
  const heicBytes = Buffer.from(heic.outputs[0].b64, "base64");
  assert(heicBytes.subarray(4, 8).toString() === "ftyp", "HEIC output is not a real HEIF file");
  const heicPng = await convert([{ name: "shape.heic", bytes: heicBytes }], "png");
  assert(!heicPng.failures.length, `heic→png failed ${JSON.stringify(heicPng.failures)}`);
  const heicSize = await inspectImage(heicPng.outputs[0].b64);
  assert(heicSize.width === 40 && heicSize.height === 24, `HEIC roundtrip size ${heicSize.width}x${heicSize.height}`);

  for (const [name, bytes] of [["shape.png", shape], ["pixel.webp", webp], ["shape.tiff", tiff()]]) {
    const report = await convert([{ name, bytes }], "png");
    assert(!report.failures.length, `${name}→png failed ${JSON.stringify(report.failures)}`);
  }
  const jpegIn = await convert([{ name: "shape.png", bytes: shape }], "jpg");
  const jpegBack = await convert([{ name: "shape.jpg", bytes: Buffer.from(jpegIn.outputs[0].b64, "base64") }], "png");
  assert(!jpegBack.failures.length, `jpg→png failed ${JSON.stringify(jpegBack.failures)}`);
  if (process.platform === "darwin") {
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
    assert(size.width === 24 && size.height === 40, `EXIF orientation ${size.width}x${size.height}`);
  }
  if (process.platform === "darwin") {
    const folder = mkdtempSync(join(tmpdir(), "muda-heic-"));
    const pngPath = join(folder, "apple.png");
    const heicPath = join(folder, "apple.heic");
    writeFileSync(pngPath, shape);
    execFileSync("sips", ["-s", "format", "heic", pngPath, "--out", heicPath]);
    const apple = await convert([{ name: "apple.heic", bytes: readFileSync(heicPath) }], "png");
    assert(!apple.failures.length, `Apple HEIC failed ${JSON.stringify(apple.failures)}`);
    const appleSize = await inspectImage(apple.outputs[0].b64);
    assert(appleSize.width === 40 && appleSize.height === 24, `Apple HEIC size ${appleSize.width}x${appleSize.height}`);
  }

  const pdf = simplePdf(3);
  const jpeg = await convert([{ name: "book.pdf", bytes: pdf }], "jpg");
  assert(jpeg.outputs.map((item) => item.name).join() === "book-muda-p001.jpg,book-muda-p002.jpg,book-muda-p003.jpg", jpeg.outputs.map((item) => item.name).join());
  for (const output of jpeg.outputs) {
    const size = await inspectImage(output.b64);
    assert(size.width === 160 && size.height === 220, `PDF page size ${size.width}x${size.height}`);
  }
  const rotated = await convert([{ name: "rotated.pdf", bytes: rotatedPdf() }], "png");
  const rotatedSize = await inspectImage(rotated.outputs[0].b64);
  assert(rotatedSize.width === 120 && rotatedSize.height === 80, `rotated PDF ${rotatedSize.width}x${rotatedSize.height}`);

  const combined = await convert([
    { name: "first.png", bytes: png(48, 32) },
    { name: "second.png", bytes: png(24, 40) },
  ], "pdf", { combine: true });
  assert(combined.outputs[0].name === "first-muda-combined.pdf", combined.outputs[0].name);
  const pageCount = await page.evaluate(async (payload) => {
    const pdfjs = await import("./js/vendor/pdfjs/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "./js/vendor/pdfjs/pdf.worker.mjs";
    const data = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const doc = await pdfjs.getDocument({ data }).promise;
    const first = await doc.getPage(1);
    const second = await doc.getPage(2);
    const result = { pages: doc.numPages, a: first.view, b: second.view };
    await doc.destroy();
    return result;
  }, combined.outputs[0].b64);
  assert(pageCount.pages === 2, "combined PDF page count");
  assert(pageCount.a[2] === 48 && pageCount.a[3] === 32, `combined page 1 ${pageCount.a}`);
  assert(pageCount.b[2] === 24 && pageCount.b[3] === 40, `combined page 2 ${pageCount.b}`);

  const cancelled = await page.evaluate(async (payload) => {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const controller = new AbortController();
    const pending = window.__muda.convert([{ name: "book.pdf", bytes }], "png", {
      signal: controller.signal,
      progress(update) { if (update.page === 2) controller.abort(); },
    });
    const report = await pending;
    return { cancelled: report.cancelled, outputs: report.outputs.length, failures: report.failures };
  }, pdf.toString("base64"));
  assert(cancelled.cancelled && cancelled.outputs === 0, `cancel published partial pages ${JSON.stringify(cancelled)}`);

  const locked = await convert([{ name: "private.pdf", bytes: encryptedPdf() }], "png");
  assert(locked.failures[0]?.error === "passwordProtected", `encrypted PDF ${JSON.stringify(locked.failures)}`);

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
      assert(!report.failures.length, `${name}→${format} ${JSON.stringify(report.failures)}`);
      if (format === "txt") {
        const textOut = Buffer.from(report.outputs[0].b64, "base64").toString();
        assert(textOut.includes("Hola café") && textOut.includes("Segunda línea"), `${name} text ${textOut}`);
      }
    }
  }

  const html = Buffer.from(`<html><body><p>Hola <strong>desde</strong> Muda.</p><img src="https://example.invalid/x.png"><script src="https://example.invalid/x.js"></script></body></html>`);
  const plain = await convert([{ name: "offline.html", bytes: html }], "txt");
  const text = Buffer.from(plain.outputs[0].b64, "base64").toString();
  assert(text.includes("Hola desde Muda."), text);
  assert(remoteHits.length === 0, `unexpected remote requests: ${remoteHits.join(", ")}`);

  await page.locator("#help").click();
  await page.getByText("Añadir a pantalla de inicio").waitFor();
  await page.locator("#install-close").click();
  await page.locator("#lang").click();
  await page.getByRole("heading", { name: "Give your files a new form" }).waitFor();

  const sw = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return { scope: registration.scope, caches: await caches.keys() };
  });
  assert(sw.scope.endsWith("/muda-converter/"), `SW scope ${sw.scope}`);
  await page.context().setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Give your files a new form" }).waitFor();
  console.log("browser matrix ok", capabilities);
} finally {
  await browser.close();
  server.close();
}
