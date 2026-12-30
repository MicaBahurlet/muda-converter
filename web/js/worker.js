import { detectCapabilities } from "./capabilities.js";
import { convertBatch } from "./converter.js";

let current = null;

self.onmessage = async (event) => {
  const message = event.data || {};
  if (message.type === "capabilities") {
    self.postMessage({ type: "capabilities", id: message.id, capabilities: await detectCapabilities() });
    return;
  }
  if (message.type === "cancel") {
    current?.abort();
    return;
  }
  if (message.type !== "convert") return;
  current?.abort();
  current = new AbortController();
  const files = message.files.map((file) => ({ name: file.name, bytes: new Uint8Array(file.bytes) }));
  try {
    const report = await convertBatch(files, message.format, {
      combine: message.combine,
      signal: current.signal,
      capabilities: message.capabilities,
      progress: (update) => self.postMessage({ type: "progress", id: message.id, update }),
    });
    const outputs = report.outputs.map((item) => ({ name: item.name, mime: item.mime, bytes: item.bytes.buffer }));
    self.postMessage({ type: "done", id: message.id, report: { ...report, outputs } }, outputs.map((item) => item.bytes));
  } catch (error) {
    self.postMessage({ type: "error", id: message.id, error: error?.code || "cannotWrite" });
  } finally {
    current = null;
  }
};
