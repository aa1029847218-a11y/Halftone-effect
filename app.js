const OUTPUT_WIDTH = 1026;
const OUTPUT_HEIGHT = 743;

const state = {
  items: [],
  activeIndex: -1,
  params: {
    contrast: -50,
    saturation: -100,
    noise: 30,
    dotSize: 4,
    spacing: 8,
    fitMode: "cover",
    invert: false
  }
};

const els = {
  fileInput: document.getElementById("fileInput"),
  dropZone: document.querySelector(".drop-zone"),
  canvas: document.getElementById("previewCanvas"),
  emptyState: document.getElementById("emptyState"),
  thumbStrip: document.getElementById("thumbStrip"),
  activeName: document.getElementById("activeName"),
  statusLine: document.getElementById("statusLine"),
  imageCount: document.getElementById("imageCount"),
  exportCurrent: document.getElementById("exportCurrent"),
  exportAll: document.getElementById("exportAll"),
  exportSvgCurrent: document.getElementById("exportSvgCurrent"),
  exportSvgAll: document.getElementById("exportSvgAll"),
  contrast: document.getElementById("contrast"),
  saturation: document.getElementById("saturation"),
  noise: document.getElementById("noise"),
  dotSize: document.getElementById("dotSize"),
  spacing: document.getElementById("spacing"),
  invert: document.getElementById("invert")
};

const ctx = els.canvas.getContext("2d", { willReadFrequently: true });
const sourceCanvas = document.createElement("canvas");
sourceCanvas.width = OUTPUT_WIDTH;
sourceCanvas.height = OUTPUT_HEIGHT;
const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });

let renderHandle = 0;

function clamp(value, min = 0, max = 255) {
  return Math.max(min, Math.min(max, value));
}

function updateOutputs() {
  document.getElementById("contrastValue").value = state.params.contrast;
  document.getElementById("saturationValue").value = state.params.saturation;
  document.getElementById("noiseValue").value = `${state.params.noise}%`;
  document.getElementById("dotValue").value = `${state.params.dotSize}px`;
  document.getElementById("spacingValue").value = `${state.params.spacing}px`;
}

function drawImageToSource(image) {
  sourceCtx.save();
  sourceCtx.fillStyle = "#ffffff";
  sourceCtx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

  const imageRatio = image.naturalWidth / image.naturalHeight;
  const canvasRatio = OUTPUT_WIDTH / OUTPUT_HEIGHT;
  let drawWidth = OUTPUT_WIDTH;
  let drawHeight = OUTPUT_HEIGHT;

  if (state.params.fitMode === "cover") {
    if (imageRatio > canvasRatio) {
      drawHeight = OUTPUT_HEIGHT;
      drawWidth = drawHeight * imageRatio;
    } else {
      drawWidth = OUTPUT_WIDTH;
      drawHeight = drawWidth / imageRatio;
    }
  } else if (imageRatio > canvasRatio) {
    drawWidth = OUTPUT_WIDTH;
    drawHeight = drawWidth / imageRatio;
  } else {
    drawHeight = OUTPUT_HEIGHT;
    drawWidth = drawHeight * imageRatio;
  }

  const dx = (OUTPUT_WIDTH - drawWidth) / 2;
  const dy = (OUTPUT_HEIGHT - drawHeight) / 2;
  sourceCtx.imageSmoothingQuality = "high";
  sourceCtx.drawImage(image, dx, dy, drawWidth, drawHeight);
  sourceCtx.restore();
}

function processBasePixels() {
  const imageData = sourceCtx.getImageData(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  const data = imageData.data;
  const contrastFactor = (259 * (state.params.contrast + 255)) / (255 * (259 - state.params.contrast));
  const saturationFactor = 1 + state.params.saturation / 100;
  const noiseAmplitude = 255 * (state.params.noise / 100);

  for (let i = 0; i < data.length; i += 4) {
    const pixel = i / 4;
    const x = pixel % OUTPUT_WIDTH;
    const y = Math.floor(pixel / OUTPUT_WIDTH);
    let r = contrastFactor * (data[i] - 128) + 128;
    let g = contrastFactor * (data[i + 1] - 128) + 128;
    let b = contrastFactor * (data[i + 2] - 128) + 128;

    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = lum + (r - lum) * saturationFactor;
    g = lum + (g - lum) * saturationFactor;
    b = lum + (b - lum) * saturationFactor;

    const grain = (pseudoNoise(x, y) - 0.5) * noiseAmplitude;
    const gray = clamp(lum + grain);
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
    data[i + 3] = 255;
  }

  return imageData;
}

function pseudoNoise(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function renderHalftone(imageData) {
  const data = imageData.data;
  const spacing = state.params.spacing;
  const maxRadius = state.params.dotSize;

  ctx.save();
  ctx.fillStyle = state.params.invert ? "#000000" : "#ffffff";
  ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  ctx.fillStyle = state.params.invert ? "#ffffff" : "#000000";

  for (let y = spacing / 2; y < OUTPUT_HEIGHT; y += spacing) {
    for (let x = spacing / 2; x < OUTPUT_WIDTH; x += spacing) {
      const ix = Math.floor(y) * OUTPUT_WIDTH + Math.floor(x);
      const gray = data[ix * 4];
      const ink = state.params.invert ? gray / 255 : 1 - gray / 255;
      const radius = Math.max(0.15, ink * maxRadius);
      if (radius <= 0.2) continue;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function render() {
  cancelAnimationFrame(renderHandle);
  renderHandle = requestAnimationFrame(() => {
    const item = state.items[state.activeIndex];
    if (!item) {
      ctx.clearRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
      return;
    }

    drawImageToSource(item.image);
    renderHalftone(processBasePixels());
  });
}

function setActive(index) {
  state.activeIndex = index;
  const item = state.items[index];
  els.emptyState.classList.toggle("hidden", Boolean(item));
  els.activeName.textContent = item ? item.file.name : "等待导入";
  els.statusLine.textContent = item ? `${item.image.naturalWidth} x ${item.image.naturalHeight} → ${OUTPUT_WIDTH} x ${OUTPUT_HEIGHT}px` : "输出尺寸固定为 1026 x 743px";
  els.exportCurrent.disabled = !item;
  els.exportAll.disabled = state.items.length === 0;
  els.exportSvgCurrent.disabled = !item;
  els.exportSvgAll.disabled = state.items.length === 0;
  renderThumbs();
  render();
}

function removeItem(index) {
  const removed = state.items.splice(index, 1)[0];
  if (removed) {
    URL.revokeObjectURL(removed.url);
  }

  if (state.items.length === 0) {
    setActive(-1);
    return;
  }

  if (index < state.activeIndex) {
    setActive(state.activeIndex - 1);
    return;
  }

  if (index === state.activeIndex) {
    setActive(Math.min(index, state.items.length - 1));
    return;
  }

  setActive(state.activeIndex);
}

function renderThumbs() {
  els.thumbStrip.innerHTML = "";
  state.items.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `thumb${index === state.activeIndex ? " active" : ""}`;
    button.addEventListener("click", () => setActive(index));

    const img = document.createElement("img");
    img.src = item.url;
    img.alt = item.file.name;

    const label = document.createElement("span");
    label.textContent = item.file.name;

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "thumb-remove";
    removeButton.setAttribute("aria-label", `删除 ${item.file.name}`);
    removeButton.textContent = "×";
    removeButton.addEventListener("click", (event) => {
      event.stopPropagation();
      removeItem(index);
    });

    button.append(img, label, removeButton);
    els.thumbStrip.append(button);
  });

  els.imageCount.textContent = state.items.length;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ file, image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`无法读取图片：${file.name}`));
    };
    image.src = url;
  });
}

async function addFiles(fileList) {
  const files = Array.from(fileList).filter((file) => file.type.startsWith("image/"));
  if (!files.length) return;

  const loaded = await Promise.all(files.map(loadImage));
  state.items.push(...loaded);
  setActive(state.activeIndex === -1 ? 0 : state.items.length - loaded.length);
}

function safeName(name) {
  return name.replace(/\.[^.]+$/, "").replace(/[^\w\u4e00-\u9fa5-]+/g, "_");
}

function downloadCanvas(filename) {
  const link = document.createElement("a");
  link.href = els.canvas.toDataURL("image/png");
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

function downloadText(filename, text, type) {
  const blob = new Blob([text], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  URL.revokeObjectURL(link.href);
  link.remove();
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&apos;"
  })[char]);
}

function getHalftoneDots(image) {
  drawImageToSource(image);
  const imageData = processBasePixels();
  const data = imageData.data;
  const dots = [];
  const spacing = state.params.spacing;
  const maxRadius = state.params.dotSize;

  for (let y = spacing / 2; y < OUTPUT_HEIGHT; y += spacing) {
    for (let x = spacing / 2; x < OUTPUT_WIDTH; x += spacing) {
      const ix = Math.floor(y) * OUTPUT_WIDTH + Math.floor(x);
      const gray = data[ix * 4];
      const ink = state.params.invert ? gray / 255 : 1 - gray / 255;
      const radius = Math.max(0.15, ink * maxRadius);
      if (radius > 0.2) {
        dots.push({ x, y, radius });
      }
    }
  }

  return dots;
}

function buildSvg(item) {
  const dots = getHalftoneDots(item.image);
  const background = state.params.invert ? "#000000" : "#ffffff";
  const foreground = state.params.invert ? "#ffffff" : "#000000";
  const circles = dots.map((dot) => {
    const x = Number(dot.x.toFixed(2));
    const y = Number(dot.y.toFixed(2));
    const r = Number(dot.radius.toFixed(3));
    return `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  }).join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${OUTPUT_WIDTH}" height="${OUTPUT_HEIGHT}" viewBox="0 0 ${OUTPUT_WIDTH} ${OUTPUT_HEIGHT}" role="img" aria-label="${escapeXml(item.file.name)} halftone">`,
    `<rect width="100%" height="100%" fill="${background}"/>`,
    `<g fill="${foreground}">${circles}</g>`,
    "</svg>"
  ].join("");
}

async function exportItem(index) {
  setActive(index);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const item = state.items[index];
  downloadCanvas(`${safeName(item.file.name)}_halftone_1026x743.png`);
}

async function exportSvgItem(index) {
  setActive(index);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const item = state.items[index];
  const svg = buildSvg(item);
  downloadText(`${safeName(item.file.name)}_halftone_1026x743.svg`, svg, "image/svg+xml;charset=utf-8");
}

function bindControls() {
  const sliders = ["contrast", "saturation", "noise", "dotSize", "spacing"];
  sliders.forEach((key) => {
    els[key].addEventListener("input", () => {
      state.params[key] = Number(els[key].value);
      updateOutputs();
      render();
    });
  });

  document.querySelectorAll("input[name='fitMode']").forEach((input) => {
    input.addEventListener("change", () => {
      state.params.fitMode = input.value;
      render();
    });
  });

  els.invert.addEventListener("change", () => {
    state.params.invert = els.invert.checked;
    render();
  });
}

els.fileInput.addEventListener("change", (event) => addFiles(event.target.files));
els.exportCurrent.addEventListener("click", () => exportItem(state.activeIndex));
els.exportSvgCurrent.addEventListener("click", () => exportSvgItem(state.activeIndex));
els.exportAll.addEventListener("click", async () => {
  const previousIndex = state.activeIndex;
  els.exportAll.disabled = true;
  for (let index = 0; index < state.items.length; index += 1) {
    await exportItem(index);
    await new Promise((resolve) => setTimeout(resolve, 180));
  }
  els.exportAll.disabled = false;
  setActive(previousIndex);
});
els.exportSvgAll.addEventListener("click", async () => {
  const previousIndex = state.activeIndex;
  els.exportSvgAll.disabled = true;
  for (let index = 0; index < state.items.length; index += 1) {
    await exportSvgItem(index);
    await new Promise((resolve) => setTimeout(resolve, 180));
  }
  els.exportSvgAll.disabled = false;
  setActive(previousIndex);
});

["dragenter", "dragover"].forEach((eventName) => {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.remove("dragover");
  });
});

els.dropZone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));

bindControls();
updateOutputs();
renderThumbs();
