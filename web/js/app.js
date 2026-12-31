import { canCombine, commonOutputs, inputFormat } from "./formats.js";
import { detectLanguage, t } from "./i18n.js";

const state = {
  lang: detectLanguage(),
  files: [],
  format: null,
  combine: false,
  busy: false,
  capabilities: { imageEncoders: ["png", "jpg"] },
  report: null,
  deferredInstall: null,
  capabilitiesReady: false,
};

const els = {
  lang: document.querySelector("#lang"),
  badge: document.querySelector("#badge"),
  title: document.querySelector("#hero-title"),
  copy: document.querySelector("#hero-copy"),
  formats: document.querySelector("#formats"),
  drop: document.querySelector("#drop"),
  picker: document.querySelector("#picker"),
  choose: document.querySelector("#choose"),
  selection: document.querySelector("#selection"),
  selectionTitle: document.querySelector("#selection-title"),
  selectionList: document.querySelector("#selection-list"),
  clear: document.querySelector("#clear"),
  options: document.querySelector("#options"),
  formatTitle: document.querySelector("#format-title"),
  formatsOut: document.querySelector("#formats-out"),
  formatHelp: document.querySelector("#format-help"),
  combineWrap: document.querySelector("#combine-wrap"),
  combine: document.querySelector("#combine"),
  combineLabel: document.querySelector("#combine-label"),
  convert: document.querySelector("#convert"),
  notice: document.querySelector("#notice"),
  progress: document.querySelector("#progress"),
  progressTitle: document.querySelector("#progress-title"),
  progressBar: document.querySelector("#progress-bar"),
  progressDetail: document.querySelector("#progress-detail"),
  cancel: document.querySelector("#cancel"),
  results: document.querySelector("#results"),
  footer: document.querySelector("#footer"),
  install: document.querySelector("#install"),
  help: document.querySelector("#help"),
  credit: document.querySelector("#credit"),
  dialog: document.querySelector("#install-dialog"),
};

let worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
let job = 0;

function copy(key, vars) {
  return t(state.lang, key, vars);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
}

function installPath() {
  const ua = navigator.userAgent || "";
  const iPad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPad) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Firefox\//.test(ua) && !/Seamonkey/i.test(ua)) return "firefoxDesktop";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua)) return "safariMac";
  return "chromeDesktop";
}

function highlightInstallPath() {
  const current = installPath();
  const keys = {
    chromeDesktop: "install.chromeDesktop",
    safariMac: "install.safariMac",
    firefoxDesktop: "install.firefoxDesktop",
    ios: "install.ios",
    android: "install.android",
  };
  document.querySelector("#install-path").textContent = copy(keys[current]);
  document.querySelector("#install-visual").hidden = current !== "chromeDesktop";
  document.querySelector("#install-ready").hidden = !state.deferredInstall;
  document.querySelector("#install-confirm").hidden = !state.deferredInstall;
  els.install.hidden = isStandalone();
  document.querySelector("#install-dialog").dataset.platform = current;
}

async function promptInstall() {
  if (!state.deferredInstall) return false;
  const promptEvent = state.deferredInstall;
  state.deferredInstall = null;
  highlightInstallPath();
  promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice?.outcome === "accepted";
}

function renderChrome() {
  document.documentElement.lang = state.lang;
  els.lang.textContent = copy("button.language");
  els.lang.setAttribute("aria-label", copy("lang.label"));
  els.badge.textContent = copy("badge.local");
  els.title.textContent = copy("hero.title");
  els.copy.textContent = copy("hero.description");
  els.formats.textContent = copy("formats.list");
  els.choose.textContent = copy("button.choose");
  els.clear.textContent = copy("button.clear");
  els.formatTitle.textContent = copy("format.title");
  els.combineLabel.textContent = copy("format.combine");
  els.convert.textContent = copy("button.convert");
  els.cancel.textContent = copy("button.cancel");
  els.footer.textContent = copy("footer.original");
  els.install.textContent = copy("button.install");
  els.help.textContent = copy("button.help");
  els.credit.textContent = copy("credit.author");
  document.querySelector("#install-title").textContent = copy("install.title");
  document.querySelector("#install-ready").textContent = copy("install.ready");
  document.querySelector("#install-icon").textContent = copy("install.icon");
  document.querySelector("#install-help").textContent = copy("install.help");
  document.querySelector("#install-confirm").textContent = copy("install.confirm");
  highlightInstallPath();
  els.drop.setAttribute("aria-label", copy("drop.label"));
}

function renderSelection() {
  const hasFiles = state.files.length > 0;
  els.selection.hidden = !hasFiles;
  if (!hasFiles) return;
  els.selectionTitle.textContent = state.files.length === 1 ? state.files[0].name : copy("selection.count", { n: state.files.length });
  els.selectionList.textContent = state.files.length > 1 ? state.files.map((file) => file.name).join(" · ") : "";
  const options = commonOutputs(state.files.map((file) => file.name), state.capabilities.imageEncoders);
  els.options.hidden = options.length === 0;
  els.formatsOut.replaceChildren();
  for (const format of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = format.toUpperCase();
    button.setAttribute("aria-pressed", String(format === state.format));
    button.disabled = state.busy;
    button.addEventListener("click", () => {
      state.format = format;
      renderSelection();
    });
    els.formatsOut.append(button);
  }
  els.formatHelp.textContent = state.format ? copy(`help.${state.format}`) : "";
  const combinable = canCombine(state.files.map((file) => file.name), state.format);
  els.combineWrap.hidden = !combinable;
  els.combine.checked = combinable && state.combine;
  els.convert.hidden = state.busy;
  els.clear.disabled = state.busy;
  els.choose.disabled = state.busy;
}

function setNotice(text) {
  els.notice.hidden = !text;
  els.notice.textContent = text || "";
}

async function selectFiles(fileList) {
  if (state.busy) return;
  const incoming = [...fileList];
  const valid = [];
  const seen = new Set();
  for (const file of incoming) {
    if (!inputFormat(file.name) || seen.has(file.name + file.size + file.lastModified)) continue;
    seen.add(file.name + file.size + file.lastModified);
    valid.push(file);
  }
  if (!valid.length) {
    setNotice(copy(incoming.length ? "error.unsupported" : "selection.failed"));
    return;
  }
  state.files = valid;
  const options = commonOutputs(valid.map((file) => file.name), state.capabilities.imageEncoders);
  if (!options.includes(state.format)) state.format = options[0] || null;
  state.combine = false;
  state.report = null;
  els.results.hidden = true;
  setNotice(options.length ? (incoming.length !== valid.length ? copy("selection.skipped") : "") : copy("selection.incompatible"));
  renderSelection();
}

function renderReport(report) {
  els.results.hidden = false;
  els.results.replaceChildren();
  if (report.cancelled) {
    const p = document.createElement("p");
    p.textContent = copy("result.cancelled");
    els.results.append(p);
  }
  if (report.outputs.length) {
    const head = document.createElement("div");
    head.className = "results-head";
    const label = document.createElement("p");
    label.textContent = report.outputs.length === 1 ? copy("result.one") : copy("result.many", { n: report.outputs.length });
    const button = document.createElement("button");
    button.type = "button";
    button.className = "solid";
    button.textContent = report.outputs.length === 1 ? copy("button.download") : copy("button.downloadAll");
    button.addEventListener("click", () => downloadAll(report.outputs));
    head.append(label, button);
    const list = document.createElement("ul");
    for (const output of report.outputs) {
      const item = document.createElement("li");
      item.textContent = output.name;
      list.append(item);
    }
    els.results.append(head, list);
  }
  if (report.warnings?.length) {
    const title = document.createElement("p");
    title.textContent = copy("result.missing");
    els.results.append(title);
    for (const warning of report.warnings) {
      const line = document.createElement("p");
      line.className = "muted";
      line.textContent = `${warning.source}: ${warning.missing.join(" ")}`;
      els.results.append(line);
    }
  }
  if (report.failures.length) {
    const title = document.createElement("p");
    title.textContent = copy("result.errors");
    els.results.append(title);
    for (const failure of report.failures) {
      const line = document.createElement("p");
      line.className = "muted";
      line.textContent = `${failure.sources.join(", ")}: ${copy(`error.${failure.error}`)}`;
      els.results.append(line);
    }
  }
}

function downloadAll(outputs) {
  for (const output of outputs) {
    const blob = output.blob || new Blob([output.bytes], { type: output.mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = output.name;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

async function startConvert() {
  if (state.busy || !state.format || !state.files.length) return;
  state.busy = true;
  state.report = null;
  els.progress.hidden = false;
  els.results.hidden = true;
  els.progressTitle.textContent = copy("progress.title");
  els.cancel.disabled = false;
  renderSelection();
  const id = ++job;
  const files = await Promise.all(state.files.map(async (file) => ({
    name: file.name,
    bytes: await file.arrayBuffer(),
  })));
  worker.postMessage({
    type: "convert",
    id,
    format: state.format,
    combine: canCombine(state.files.map((file) => file.name), state.format) && state.combine,
    capabilities: state.capabilities,
    files,
  }, files.map((file) => file.bytes));
}

function bindWorker() {
  worker.onmessage = (event) => {
    const message = event.data || {};
    if (message.type === "capabilities") {
      state.capabilities = message.capabilities;
      state.capabilitiesReady = true;
      window.__muda.capabilitiesReady = true;
      renderSelection();
      return;
    }
    if (message.type === "progress") {
      const update = message.update;
      const fraction = update.page && update.pageCount ? (update.page - 1) / update.pageCount : 0;
      els.progressBar.value = (update.completed + fraction) / Math.max(1, update.total);
      const pages = update.page ? (update.pageCount ? copy("progress.pages", { page: update.page, count: update.pageCount }) : copy("progress.page", { page: update.page })) : "";
      els.progressDetail.textContent = [update.source, pages].filter(Boolean).join(" · ");
      return;
    }
    if (message.type === "done") {
      state.busy = false;
      els.progress.hidden = true;
      state.report = {
        ...message.report,
        outputs: message.report.outputs.map((item) => ({
          ...item,
          blob: new Blob([item.bytes], { type: item.mime }),
        })),
      };
      renderReport(state.report);
      renderSelection();
    }
  };
}

els.lang.addEventListener("click", () => {
  state.lang = state.lang === "es" ? "en" : "es";
  localStorage.setItem("muda-lang", state.lang);
  renderChrome();
  renderSelection();
  if (state.report) renderReport(state.report);
});
els.choose.addEventListener("click", () => els.picker.click());
els.picker.addEventListener("change", () => selectFiles(els.picker.files || []));
els.clear.addEventListener("click", () => {
  if (state.busy) return;
  state.files = [];
  state.format = null;
  state.combine = false;
  state.report = null;
  els.results.hidden = true;
  setNotice("");
  renderSelection();
});
els.convert.addEventListener("click", startConvert);
els.cancel.addEventListener("click", () => {
  els.progressTitle.textContent = copy("progress.cancelling");
  els.cancel.disabled = true;
  worker.postMessage({ type: "cancel" });
});
els.combine.addEventListener("change", () => { state.combine = els.combine.checked; });
  els.help.addEventListener("click", () => {
    highlightInstallPath();
    els.dialog.showModal();
  });
els.install.addEventListener("click", async () => {
  if (await promptInstall()) return;
  highlightInstallPath();
  els.dialog.showModal();
});
document.querySelector("#install-confirm").addEventListener("click", async () => {
  const accepted = await promptInstall();
  if (accepted) els.dialog.close();
});

for (const eventName of ["dragenter", "dragover"]) {
  els.drop.addEventListener(eventName, (event) => {
    event.preventDefault();
    if (!state.busy) {
      els.drop.classList.add("hover");
      els.copy.textContent = copy("hero.drop");
    }
  });
}
els.drop.addEventListener("dragleave", () => {
  els.drop.classList.remove("hover");
  els.copy.textContent = copy("hero.description");
});
els.drop.addEventListener("drop", (event) => {
  event.preventDefault();
  els.drop.classList.remove("hover");
  els.copy.textContent = copy("hero.description");
  selectFiles(event.dataTransfer?.files || []);
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.deferredInstall = event;
  highlightInstallPath();
});
window.addEventListener("appinstalled", () => {
  state.deferredInstall = null;
  els.install.hidden = true;
  if (els.dialog.open) els.dialog.close();
});

bindWorker();
worker.postMessage({ type: "capabilities", id: 0 });
renderChrome();
renderSelection();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register(new URL("../sw.js", import.meta.url), { scope: "./" }).catch(() => {});
}

window.__muda = {
  convert: async (files, format, options = {}) => {
    const { convertBatch } = await import("./converter.js");
    return convertBatch(files, format, { ...options, capabilities: options.capabilities || state.capabilities });
  },
  capabilities: () => state.capabilities,
  capabilitiesReady: false,
};
