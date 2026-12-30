import assert from "node:assert/strict";
import { createServer } from "node:net";
import { describe, test } from "node:test";
import { commonOutputs } from "../js/formats.js";
import { parseHtml } from "../js/engines/html.js";
import { parseRtf, writeRtf } from "../js/engines/rtf.js";
import { parseDocx, writeDocx } from "../js/engines/docx.js";
import { readRuns, runsToText, writeDocument } from "../js/engines/documents.js";
import { decodePlainText } from "../js/engines/text.js";
import { uniqueNames, resultName, pageName } from "../js/names.js";
import { PDFDocument } from "../js/vendor/pdf-lib.js";

const encoders = ["png", "jpg", "heic"];

describe("format intersection", () => {
  test("matches native batch options", () => {
    assert.deepEqual(commonOutputs(["book.pdf"], encoders), ["png", "jpg"]);
    assert.deepEqual(commonOutputs(["photo.jpeg", "letter.docx"], encoders), ["pdf"]);
    assert.deepEqual(commonOutputs(["book.pdf", "letter.docx"], encoders), []);
    assert.deepEqual(commonOutputs(["source.py"], encoders), []);
  });
});

describe("names", () => {
  test("keeps original stems and page suffixes", () => {
    assert.equal(resultName("notes.txt", "txt"), "notes-muda.txt");
    assert.equal(pageName("book.pdf", 1, "jpg"), "book-muda-p001.jpg");
    assert.deepEqual(uniqueNames(["a-muda.txt", "a-muda.txt"]), ["a-muda.txt", "a-muda-2.txt"]);
  });
});

describe("documents", () => {
  test("reads txt utf8 and utf16", () => {
    assert.equal(decodePlainText(new TextEncoder().encode("Hola café")), "Hola café");
    const utf16 = Buffer.from("\ufeffLínea 1", "utf16le");
    assert.equal(decodePlainText(utf16), "Línea 1");
  });

  test("roundtrips html, rtf and docx text", async () => {
    const html = new TextEncoder().encode("<html><title>Ignore</title><h1>Hola caf&eacute;</h1><p>Segunda <b>línea</b></p></html>");
    const rtf = new TextEncoder().encode("{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Helvetica;}}\\f0 Hola caf\\'e9\\par Segunda \\b l\\'ednea\\b0}");
    const docx = writeDocx([
      { text: "Hola café", bold: true, italic: false, size: 15 },
      { text: "\nSegunda línea", bold: false, italic: false, size: 12 },
    ]);
    for (const [input, bytes] of [["html", html], ["rtf", rtf], ["docx", docx]]) {
      const runs = readRuns(bytes, input);
      const text = runsToText(runs);
      assert.match(text, /Hola café/);
      assert.match(text, /Segunda línea/);
      if (input === "docx") assert.equal(runs[0].bold, true);
      for (const output of ["txt", "rtf", "docx", "pdf"]) {
        const written = await writeDocument(runs, output);
        if (output === "txt") assert.match(new TextDecoder().decode(written.bytes), /Hola café/);
        if (output === "rtf") assert.match(runsToText(parseRtf(written.bytes)), /Hola café/);
        if (output === "docx") assert.match(runsToText(parseDocx(written.bytes)), /Segunda línea/);
        if (output === "pdf") {
          const pdf = await PDFDocument.load(written.bytes);
          assert.ok(pdf.getPageCount() >= 1);
          assert.deepEqual(written.missing, []);
        }
      }
    }
  });

  test("paginates long text PDFs", async () => {
    const text = Array.from({ length: 260 }, (_, i) => `Línea ${i + 1}`).join("\n");
    const pdfBytes = await writeDocument([{ text, bold: false, italic: false, size: 12 }], "pdf");
    const pdf = await PDFDocument.load(pdfBytes.bytes);
    assert.ok(pdf.getPageCount() > 1);
  });

  test("keeps extended unicode in generated PDFs", async () => {
    const sample = "Café naïve Ελληνικά кириллица «hola» — → ← ↔";
    const written = await writeDocument([{ text: sample, bold: false, italic: false, size: 12 }], "pdf");
    assert.deepEqual(written.missing, []);
    const extracted = await extractPdfText(written.bytes);
    for (const piece of ["Café", "naïve", "Ελληνικά", "кириллица", "→", "←"]) {
      assert.match(extracted, new RegExp(piece));
    }
    const cjk = await writeDocument([{ text: "你好こんにちは", bold: false, italic: false, size: 12 }], "pdf");
    assert.deepEqual(cjk.missing, []);
    assert.match(await extractPdfText(cjk.bytes), /你好/);
    const emoji = await writeDocument([{ text: "Aviso 😀", bold: false, italic: false, size: 12 }], "pdf");
    assert.deepEqual(emoji.missing, []);
    assert.match(await extractPdfText(emoji.bytes), /😀/);
    const latinPdf = await writeDocument([{ text: sample, bold: false, italic: false, size: 12 }], "pdf");
    assert.ok(latinPdf.bytes.length < 200_000, `subset PDF too large: ${latinPdf.bytes.length}`);
  });

  test("reports characters that no packaged font can draw", async () => {
    const rare = "\u{13000}";
    const written = await writeDocument([{ text: `Visible ${rare}`, bold: false, italic: false, size: 12 }], "pdf");
    assert.ok(written.missing.includes(rare), `missing ${JSON.stringify(written.missing)}`);
    const extracted = await extractPdfText(written.bytes);
    assert.match(extracted, /Visible/);
    assert.doesNotMatch(extracted, /\?/);
  });
});

async function extractPdfText(bytes) {
  const pdfjs = await import("../js/vendor/pdfjs/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../js/vendor/pdfjs/pdf.worker.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: true }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((item) => item.str).join("");
  }
  await doc.destroy();
  return text;
}

describe("html privacy", () => {
  test("does not request resources or keep ignored markup", async () => {
    const hits = [];
    const server = createServer((socket) => {
      hits.push(socket.remoteAddress);
      socket.end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const remote = `http://127.0.0.1:${port}/`;
    const html = new TextEncoder().encode(`<!doctype html SYSTEM "${remote}dtd">
      <html><head><link rel="stylesheet" href="${remote}css"><style>@import '${remote}import';</style></head>
      <body><p>Hola <strong>desde</strong> <a href="${remote}link">Muda</a>.</p>
      <img src="${remote}image"><iframe src="${remote}frame"></iframe>
      <object data="${remote}object">Skip object</object><script src="${remote}js">Skip script</script></body></html>`);
    const text = runsToText(parseHtml(html)).replace(/\s+/g, " ").trim();
    assert.equal(text, "Hola desde Muda.");
    await new Promise((resolve) => setTimeout(resolve, 50));
    server.close();
    assert.deepEqual(hits, []);
  });
});

describe("protected documents", () => {
  test("rejects encrypted zip and compound files", () => {
    const encrypted = writeDocx([{ text: "secreto", bold: false, italic: false, size: 12 }]);
    encrypted[6] |= 1;
    assert.throws(() => parseDocx(encrypted), (error) => error.code === "passwordProtected");
    const compound = new Uint8Array(64);
    compound.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const marker = Buffer.from("EncryptedPackage", "utf16le");
    compound.set(marker, 16);
    assert.throws(() => parseDocx(compound), (error) => error.code === "passwordProtected");
  });
});
