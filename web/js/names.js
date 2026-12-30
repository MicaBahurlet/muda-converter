const encoder = new TextEncoder();

export function stemFor(name) {
  const base = String(name || "file").replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  let stem = base || "file";
  while (encoder.encode(stem).length > 180) stem = stem.slice(0, -1);
  return stem || "file";
}

export function pageName(sourceName, page, format) {
  return `${stemFor(sourceName)}-muda-p${String(page).padStart(3, "0")}.${format}`;
}

export function resultName(sourceName, format, combined = false) {
  return combined ? `${stemFor(sourceName)}-muda-combined.pdf` : `${stemFor(sourceName)}-muda.${format}`;
}

export function uniqueNames(names) {
  const used = new Set();
  return names.map((name) => {
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
    const dot = name.lastIndexOf(".");
    const stem = dot >= 0 ? name.slice(0, dot) : name;
    const ext = dot >= 0 ? name.slice(dot) : "";
    let n = 2;
    let candidate = `${stem}-${n}${ext}`;
    while (used.has(candidate)) {
      n += 1;
      candidate = `${stem}-${n}${ext}`;
    }
    used.add(candidate);
    return candidate;
  });
}
