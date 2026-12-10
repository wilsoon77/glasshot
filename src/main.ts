import "./styles.css";
import { ICONS } from "./icons";
import {
  drawAnnotationSelectionBox,
  exportAnnotatedPng,
  hitTestAnnotations,
  normalizeRect,
  renderAnnotations,
  translateAnnotation,
} from "./renderer";
import {
  PALETTE_COLORS,
  STROKE_SIZES,
  type Annotation,
  type Point,
  type Rect,
  type ScreenCapturePayload,
  type ToolType,
} from "./types";

const isTauri = () => "__TAURI_INTERNALS__" in window;

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

interface AppState {
  mode: "launcher" | "editor";
  sourceImage: HTMLImageElement | null;
  captureWidth: number;
  captureHeight: number;
  selection: Rect | null;
  tool: ToolType;
  color: string;
  strokeWidth: number;
  blurRadius: number;
  pixelBlockSize: number;
  annotations: Annotation[];
  redoStack: Annotation[];
  selectedAnnotationId: string | null;
  draft: Annotation | null;
  isDrawing: boolean;
  dragMode: "none" | "create-selection" | "move-selection" | "move-annotation" | "draw";
  dragOrigin: Point;
  lastDragPoint: Point;
  selectionStart: Rect | null;
}

const state: AppState = {
  mode: "launcher",
  sourceImage: null,
  captureWidth: 0,
  captureHeight: 0,
  selection: null,
  tool: "select",
  color: PALETTE_COLORS[0],
  strokeWidth: STROKE_SIZES[1].value,
  blurRadius: 14,
  pixelBlockSize: 14,
  annotations: [],
  redoStack: [],
  selectedAnnotationId: null,
  draft: null,
  isDrawing: false,
  dragMode: "none",
  dragOrigin: { x: 0, y: 0 },
  lastDragPoint: { x: 0, y: 0 },
  selectionStart: null,
};

let activeShortcutLabel = "Alt+Shift+S";

const appRoot = document.getElementById("app") as HTMLDivElement;

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let toolbarDock: HTMLDivElement | null = null;
let sizeBadge: HTMLDivElement | null = null;
let hintBanner: HTMLDivElement | null = null;
let toastEl: HTMLDivElement | null = null;
let activeTextInput: HTMLTextAreaElement | null = null;
let toastTimer: number | undefined;

function nextCounterValue(): number {
  let maxVal = 0;
  for (const a of state.annotations) {
    if (a.type === "counter" && a.value > maxVal) {
      maxVal = a.value;
    }
  }
  return maxVal + 1;
}

function showToast(message: string): void {
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.className = "toast liquid-glass";
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl?.classList.remove("visible");
  }, 2200);
}

function getScale(): { sx: number; sy: number } {
  if (!canvas || !state.sourceImage) return { sx: 1, sy: 1 };
  const rect = canvas.getBoundingClientRect();
  return {
    sx: state.sourceImage.naturalWidth / Math.max(1, rect.width),
    sy: state.sourceImage.naturalHeight / Math.max(1, rect.height),
  };
}

function clientToImage(clientX: number, clientY: number): Point {
  if (!canvas) return { x: clientX, y: clientY };
  const rect = canvas.getBoundingClientRect();
  const { sx, sy } = getScale();
  return {
    x: Math.max(0, Math.min(state.captureWidth, (clientX - rect.left) * sx)),
    y: Math.max(0, Math.min(state.captureHeight, (clientY - rect.top) * sy)),
  };
}

function imageToClient(pt: Point): Point {
  if (!canvas) return pt;
  const rect = canvas.getBoundingClientRect();
  const { sx, sy } = getScale();
  return {
    x: rect.left + pt.x / sx,
    y: rect.top + pt.y / sy,
  };
}

function loadCaptureIntoEditor(payload: ScreenCapturePayload): void {
  const img = new Image();
  img.onload = () => {
    state.mode = "editor";
    state.sourceImage = img;
    state.captureWidth = img.naturalWidth;
    state.captureHeight = img.naturalHeight;
    state.selection = null;
    state.tool = "select";
    state.annotations = [];
    state.redoStack = [];
    state.draft = null;
    renderEditorShell();
  };
  img.src = payload.dataUrl;
}

function renderLauncherShell(): void {
  state.mode = "launcher";
  appRoot.innerHTML = `
    <div class="launcher-shell">
      <div class="launcher-card">
        <div class="launcher-header" data-tauri-drag-region>
          <div class="brand" data-tauri-drag-region>
            <div class="brand-orb">${ICONS.camera}</div>
            <div>
              <div class="brand-title">Glasshot</div>
              <div class="brand-sub">Captura y anotacion local en Windows</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button id="btn-tray" class="glass-btn icon-only-btn" title="Minimizar a bandeja (~5 MB RAM)">
              ${ICONS.tray}
            </button>
          </div>
        </div>
        <div class="launcher-actions">
          <button id="btn-capture" class="glass-btn primary">
            ${ICONS.camera}
            <span>Capturar pantalla</span>
            <span id="shortcut-pill" class="kbd-pill">${activeShortcutLabel}</span>
          </button>
          <button id="btn-open-file" class="glass-btn" title="Abrir una imagen PNG/JPG local para anotar">
            ${ICONS.upload}
            <span>Abrir</span>
          </button>
          <input id="file-input" type="file" accept="image/*" class="hidden" />
        </div>
      </div>
    </div>
  `;

  const captureBtn = document.getElementById("btn-capture");
  captureBtn?.addEventListener("click", () => {
    void triggerCapture();
  });

  const trayBtn = document.getElementById("btn-tray");
  trayBtn?.addEventListener("click", () => {
    if (isTauri()) {
      void tauriInvoke("sleep_to_tray");
    } else {
      showToast("En la app instalada esto libera WebView2 y deja solo la bandeja (~5 MB)");
    }
  });

  const openBtn = document.getElementById("btn-open-file");
  const fileInput = document.getElementById("file-input") as HTMLInputElement | null;
  openBtn?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === "string") {
        if (isTauri()) {
          await tauriInvoke("open_file_in_fullscreen");
        }
        loadCaptureIntoEditor({ width: 0, height: 0, dataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  });
}

async function triggerCapture(): Promise<void> {
  if (isTauri()) {
    try {
      await tauriInvoke("start_capture");
    } catch (err) {
      showToast(`Error al capturar: ${String(err)}`);
    }
  } else {
    showToast("Usa 'Abrir' en navegador o ejecuta Glasshot en Windows");
  }
}

function renderEditorShell(): void {
  appRoot.innerHTML = `
    <div class="editor-shell">
      <canvas id="editor-canvas"></canvas>
      <div id="hint-banner" class="hint-banner liquid-glass">
        Arrastra para seleccionar un area · <span class="kbd-pill">Esc</span> cancelar
      </div>
      <div id="size-badge" class="size-badge liquid-glass hidden"></div>
      <div id="toolbar-dock" class="toolbar-dock hidden">
        <div class="toolbar-pill liquid-glass" id="main-toolbar"></div>
        <div class="props-pill liquid-glass" id="props-toolbar"></div>
      </div>
    </div>
  `;

  canvas = document.getElementById("editor-canvas") as HTMLCanvasElement;
  ctx = canvas.getContext("2d");
  toolbarDock = document.getElementById("toolbar-dock") as HTMLDivElement;
  sizeBadge = document.getElementById("size-badge") as HTMLDivElement;
  hintBanner = document.getElementById("hint-banner") as HTMLDivElement;

  buildToolbarButtons();
  buildPropsBar();
  syncCanvasSize();
  bindCanvasEvents();
  redraw();
}

function buildToolbarButtons(): void {
  const bar = document.getElementById("main-toolbar");
  if (!bar) return;

  const tools: Array<{ id: ToolType; icon: string; title: string; key: string }> = [
    { id: "move", icon: ICONS.move, title: "Mover / editar elemento (V)", key: "V" },
    { id: "select", icon: ICONS.select, title: "Ajustar area (1)", key: "1" },
    { id: "arrow", icon: ICONS.arrow, title: "Flecha (2)", key: "2" },
    { id: "counter", icon: ICONS.counter, title: "Numerales 1, 2, 3 (3)", key: "3" },
    { id: "blur", icon: ICONS.blur, title: "Difuminar datos privados (4)", key: "4" },
    { id: "pixelate", icon: ICONS.pixelate, title: "Pixelar datos privados (5)", key: "5" },
    { id: "rect", icon: ICONS.rect, title: "Rectangulo (6)", key: "6" },
    { id: "highlight", icon: ICONS.highlight, title: "Resaltador (7)", key: "7" },
    { id: "pen", icon: ICONS.pen, title: "Lapiz libre (8)", key: "8" },
    { id: "text", icon: ICONS.text, title: "Texto (9)", key: "9" },
  ];

  bar.innerHTML = `
    ${tools
      .map(
        (t) =>
          `<button class="tool-btn ${state.tool === t.id ? "active" : ""}" data-tool="${t.id}" title="${t.title}">${t.icon}</button>`,
      )
      .join("")}
    <div class="toolbar-divider"></div>
    <button class="tool-btn" id="btn-undo" title="Deshacer (Ctrl+Z)">${ICONS.undo}</button>
    <button class="tool-btn" id="btn-redo" title="Rehacer (Ctrl+Y)">${ICONS.redo}</button>
    <div class="toolbar-divider"></div>
    <button class="tool-btn action-copy" id="btn-copy" title="Copiar al portapapeles (Ctrl+C)">${ICONS.copy}</button>
    <button class="tool-btn action-save" id="btn-save" title="Guardar PNG como... (Ctrl+S)">${ICONS.save}</button>
    <button class="tool-btn action-save" id="btn-quick-save" title="Guardado rapido en Imagenes/Glasshot">${ICONS.quickSave}</button>
    <button class="tool-btn action-close" id="btn-cancel" title="Cancelar (Esc)">${ICONS.close}</button>
  `;

  bar.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      commitActiveText();
      state.tool = btn.dataset.tool as ToolType;
      updateToolbarState();
    });
  });

  document.getElementById("btn-undo")?.addEventListener("click", undo);
  document.getElementById("btn-redo")?.addEventListener("click", redo);
  document.getElementById("btn-copy")?.addEventListener("click", () => void handleCopy());
  document.getElementById("btn-save")?.addEventListener("click", () => void handleSaveAs());
  document.getElementById("btn-quick-save")?.addEventListener("click", () => void handleQuickSave());
  document.getElementById("btn-cancel")?.addEventListener("click", () => void exitEditor());

  updateToolbarState();
}

function buildPropsBar(): void {
  const bar = document.getElementById("props-toolbar");
  if (!bar) return;

  bar.innerHTML = `
    ${PALETTE_COLORS.map(
      (c) =>
        `<button class="color-dot ${state.color === c ? "active" : ""}" data-color="${c}" style="background:${c};" title="Color ${c}"></button>`,
    ).join("")}
    <div class="toolbar-divider"></div>
    ${STROKE_SIZES.map(
      (s) =>
        `<button class="stroke-chip ${state.strokeWidth === s.value ? "active" : ""}" data-stroke="${s.value}" title="Grosor ${s.label}">${s.label}</button>`,
    ).join("")}
  `;

  bar.querySelectorAll<HTMLButtonElement>("[data-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.color = btn.dataset.color ?? PALETTE_COLORS[0];
      updateToolbarState();
    });
  });

  bar.querySelectorAll<HTMLButtonElement>("[data-stroke]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.strokeWidth = Number(btn.dataset.stroke ?? 5);
      updateToolbarState();
    });
  });
}

function updateToolbarState(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tool === state.tool);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-color]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.color === state.color);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-stroke]").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.stroke) === state.strokeWidth);
  });

  const undoBtn = document.getElementById("btn-undo") as HTMLButtonElement | null;
  const redoBtn = document.getElementById("btn-redo") as HTMLButtonElement | null;
  if (undoBtn) undoBtn.disabled = state.annotations.length === 0;
  if (redoBtn) redoBtn.disabled = state.redoStack.length === 0;

  if (canvas) {
    canvas.style.cursor =
      state.tool === "move"
        ? "default"
        : state.tool === "text"
          ? "text"
          : "crosshair";
  }
}

function syncCanvasSize(): void {
  if (!canvas || !state.sourceImage) return;
  canvas.width = state.sourceImage.naturalWidth;
  canvas.height = state.sourceImage.naturalHeight;
}

function pointInRect(pt: Point, r: Rect): boolean {
  return pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h;
}

function bindCanvasEvents(): void {
  if (!canvas) return;

  canvas.addEventListener("pointerdown", (e: PointerEvent) => {
    if (e.button !== 0 || !state.sourceImage) return;
    commitActiveText();

    const pt = clientToImage(e.clientX, e.clientY);
    state.dragOrigin = pt;
    state.lastDragPoint = pt;
    state.isDrawing = true;
    canvas?.setPointerCapture(e.pointerId);

    // First drag or select tool creates / moves selection
    if (!state.selection || state.tool === "select") {
      state.selectedAnnotationId = null;
      if (state.selection && pointInRect(pt, state.selection)) {
        state.dragMode = "move-selection";
        state.selectionStart = { ...state.selection };
      } else {
        state.dragMode = "create-selection";
        state.selection = { x: pt.x, y: pt.y, w: 0, h: 0 };
        hintBanner?.classList.add("hidden");
      }
      redraw();
      return;
    }

    // Move tool: select & drag any existing annotation
    if (state.tool === "move" && ctx) {
      const hit = hitTestAnnotations(ctx, state.annotations, pt);
      if (hit) {
        state.selectedAnnotationId = hit.id;
        state.dragMode = "move-annotation";
      } else {
        state.selectedAnnotationId = null;
        state.dragMode = "none";
        state.isDrawing = false;
      }
      redraw();
      return;
    }

    if (state.tool === "text") {
      // If clicking directly on an existing text annotation, drag it instead of creating a duplicate
      if (ctx) {
        const hit = hitTestAnnotations(ctx, state.annotations, pt);
        if (hit && hit.type === "text") {
          state.selectedAnnotationId = hit.id;
          state.dragMode = "move-annotation";
          redraw();
          return;
        }
      }
      state.selectedAnnotationId = null;
      state.isDrawing = false;
      state.dragMode = "none";
      openInlineTextEditor(pt);
      return;
    }

    state.selectedAnnotationId = null;
    state.dragMode = "draw";
    const id = crypto.randomUUID();
    switch (state.tool) {
      case "arrow":
        state.draft = {
          id,
          type: "arrow",
          start: pt,
          end: pt,
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      case "counter":
        state.draft = {
          id,
          type: "counter",
          value: nextCounterValue(),
          center: pt,
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      case "blur":
        state.draft = {
          id,
          type: "blur",
          rect: { x: pt.x, y: pt.y, w: 0, h: 0 },
          radius: state.blurRadius,
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      case "pixelate":
        state.draft = {
          id,
          type: "pixelate",
          rect: { x: pt.x, y: pt.y, w: 0, h: 0 },
          blockSize: state.pixelBlockSize,
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      case "rect":
        state.draft = {
          id,
          type: "rect",
          rect: { x: pt.x, y: pt.y, w: 0, h: 0 },
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      case "highlight":
        state.draft = {
          id,
          type: "highlight",
          rect: { x: pt.x, y: pt.y, w: 0, h: 0 },
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      case "pen":
        state.draft = {
          id,
          type: "pen",
          points: [pt],
          color: state.color,
          strokeWidth: state.strokeWidth,
        };
        break;
      default:
        break;
    }
    redraw();
  });

  canvas.addEventListener("pointermove", (e: PointerEvent) => {
    const pt = clientToImage(e.clientX, e.clientY);

    if (!state.isDrawing) {
      if (canvas && ctx && (state.tool === "move" || state.tool === "text")) {
        const hit = hitTestAnnotations(ctx, state.annotations, pt);
        if (state.tool === "move") {
          canvas.style.cursor = hit ? "move" : "default";
        } else if (state.tool === "text") {
          canvas.style.cursor = hit && hit.type === "text" ? "move" : "text";
        }
      }
      return;
    }

    if (state.dragMode === "move-annotation" && state.selectedAnnotationId) {
      const target = state.annotations.find((a) => a.id === state.selectedAnnotationId);
      if (target) {
        translateAnnotation(target, pt.x - state.lastDragPoint.x, pt.y - state.lastDragPoint.y);
        state.lastDragPoint = pt;
        redraw();
      }
      return;
    }

    if (state.dragMode === "create-selection") {
      state.selection = normalizeRect(state.dragOrigin, pt);
      redraw();
      return;
    }

    if (state.dragMode === "move-selection" && state.selectionStart) {
      const dx = pt.x - state.dragOrigin.x;
      const dy = pt.y - state.dragOrigin.y;
      state.selection = {
        x: Math.max(0, Math.min(state.captureWidth - state.selectionStart.w, state.selectionStart.x + dx)),
        y: Math.max(0, Math.min(state.captureHeight - state.selectionStart.h, state.selectionStart.y + dy)),
        w: state.selectionStart.w,
        h: state.selectionStart.h,
      };
      redraw();
      return;
    }

    if (state.dragMode === "draw" && state.draft) {
      switch (state.draft.type) {
        case "arrow":
          state.draft.end = pt;
          break;
        case "counter":
          state.draft.tail = pt;
          break;
        case "blur":
        case "pixelate":
        case "rect":
        case "highlight":
          state.draft.rect = normalizeRect(state.dragOrigin, pt);
          break;
        case "pen":
          state.draft.points.push(pt);
          break;
        default:
          break;
      }
      redraw();
    }
  });

  canvas.addEventListener("pointerup", () => {
    if (!state.isDrawing) return;
    state.isDrawing = false;

    if (state.dragMode === "create-selection") {
      if (state.selection && (state.selection.w < 12 || state.selection.h < 12)) {
        state.selection = null;
        hintBanner?.classList.remove("hidden");
      } else if (state.selection && state.tool === "select") {
        // Automatically switch to Arrow after initial selection so user can annotate right away
        state.tool = "arrow";
        updateToolbarState();
      }
    } else if (state.dragMode === "draw" && state.draft) {
      const valid = isAnnotationValid(state.draft);
      if (valid) {
        state.annotations.push(state.draft);
        state.redoStack = [];
      }
      state.draft = null;
      updateToolbarState();
    }

    state.dragMode = "none";
    state.selectionStart = null;
    redraw();
  });

  canvas.addEventListener("dblclick", (e: MouseEvent) => {
    if (!ctx || !state.sourceImage) return;
    const pt = clientToImage(e.clientX, e.clientY);
    const hit = hitTestAnnotations(ctx, state.annotations, pt);
    if (hit && hit.type === "text") {
      state.annotations = state.annotations.filter((a) => a.id !== hit.id);
      state.selectedAnnotationId = null;
      redraw();
      openInlineTextEditor(hit.position, hit.text, hit.color, hit.fontSize);
    }
  });
}

function isAnnotationValid(a: Annotation): boolean {
  switch (a.type) {
    case "arrow":
      return Math.hypot(a.end.x - a.start.x, a.end.y - a.start.y) >= 8;
    case "counter":
      return true;
    case "blur":
    case "pixelate":
    case "rect":
    case "highlight":
      return a.rect.w >= 6 && a.rect.h >= 6;
    case "pen":
      return a.points.length >= 2;
    case "text":
      return a.text.trim().length > 0;
  }
}

function openInlineTextEditor(
  imagePt: Point,
  initialText = "",
  initialColor = state.color,
  initialFontSize?: number,
): void {
  const clientPt = imageToClient(imagePt);
  const ta = document.createElement("textarea");
  ta.className = "inline-text-editor liquid-glass";
  ta.rows = 1;
  ta.value = initialText;
  ta.placeholder = "Escribe texto... (Enter para fijar)";
  ta.style.left = `${Math.min(window.innerWidth - 200, Math.max(12, clientPt.x))}px`;
  ta.style.top = `${Math.min(window.innerHeight - 80, Math.max(12, clientPt.y))}px`;
  ta.style.color = initialColor;
  const fontSize = initialFontSize ?? Math.max(18, state.strokeWidth * 4 + 8);
  ta.style.fontSize = `${Math.round(fontSize / getScale().sy)}px`;

  ta.dataset.imgX = String(imagePt.x);
  ta.dataset.imgY = String(imagePt.y);
  ta.dataset.fontSize = String(fontSize);
  ta.dataset.color = initialColor;

  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      commitActiveText();
    } else if (e.key === "Escape") {
      e.preventDefault();
      ta.remove();
      activeTextInput = null;
    }
  });

  document.body.appendChild(ta);
  activeTextInput = ta;
  ta.focus();
}

function commitActiveText(): void {
  if (!activeTextInput) return;
  const text = activeTextInput.value.trim();
  const x = Number(activeTextInput.dataset.imgX ?? 0);
  const y = Number(activeTextInput.dataset.imgY ?? 0);
  const fontSize = Number(activeTextInput.dataset.fontSize ?? 24);
  const color = activeTextInput.dataset.color ?? state.color;
  activeTextInput.remove();
  activeTextInput = null;

  if (text.length > 0) {
    const id = crypto.randomUUID();
    state.annotations.push({
      id,
      type: "text",
      position: { x, y },
      text,
      color,
      strokeWidth: state.strokeWidth,
      fontSize,
    });
    state.selectedAnnotationId = id;
    state.redoStack = [];
    updateToolbarState();
    redraw();
  }
}

function redraw(): void {
  if (!canvas || !ctx || !state.sourceImage) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(state.sourceImage, 0, 0, w, h);

  const allAnnotations = state.draft
    ? [...state.annotations, state.draft]
    : state.annotations;

  renderAnnotations(ctx, state.sourceImage, allAnnotations, 0, 0);

  if (state.selectedAnnotationId) {
    const selected = state.annotations.find((a) => a.id === state.selectedAnnotationId);
    if (selected) {
      drawAnnotationSelectionBox(ctx, selected, getScale().sx);
    }
  }

  // Dim outside selected region
  if (state.selection && state.selection.w > 0 && state.selection.h > 0) {
    const sel = state.selection;
    ctx.save();
    ctx.fillStyle = "rgba(7, 11, 20, 0.56)";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.rect(sel.x, sel.y, sel.w, sel.h);
    ctx.fill("evenodd");

    // Crisp Liquid Glass selection border
    ctx.strokeStyle = "rgba(125, 211, 252, 0.92)";
    ctx.lineWidth = Math.max(2, getScale().sx * 1.5);
    ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);

    // Corner handles
    const hs = Math.max(7, getScale().sx * 5);
    const corners: Point[] = [
      { x: sel.x, y: sel.y },
      { x: sel.x + sel.w, y: sel.y },
      { x: sel.x, y: sel.y + sel.h },
      { x: sel.x + sel.w, y: sel.y + sel.h },
    ];
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#0A84FF";
    ctx.lineWidth = Math.max(1.5, getScale().sx * 1.2);
    for (const c of corners) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, hs / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    positionFloatingUI(sel);
  } else {
    // Dim full screen lightly while waiting for selection
    ctx.save();
    ctx.fillStyle = "rgba(7, 11, 20, 0.34)";
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    toolbarDock?.classList.add("hidden");
    sizeBadge?.classList.add("hidden");
  }
}

function positionFloatingUI(sel: Rect): void {
  if (!toolbarDock || !sizeBadge) return;

  const topLeft = imageToClient({ x: sel.x, y: sel.y });
  const bottomRight = imageToClient({ x: sel.x + sel.w, y: sel.y + sel.h });

  // Size badge above top-left corner
  sizeBadge.textContent = `${Math.round(sel.w)} × ${Math.round(sel.h)} px`;
  sizeBadge.classList.remove("hidden");
  sizeBadge.style.left = `${Math.max(10, topLeft.x)}px`;
  sizeBadge.style.top = `${Math.max(10, topLeft.y - 32)}px`;

  // Floating Liquid Glass toolbar positioned gracefully below or above selection
  toolbarDock.classList.remove("hidden");
  const dockRect = toolbarDock.getBoundingClientRect();
  const dockW = dockRect.width || 560;
  const dockH = dockRect.height || 92;

  const centerX = (topLeft.x + bottomRight.x) / 2;
  const clampedLeft = Math.max(14, Math.min(window.innerWidth - dockW - 14, centerX - dockW / 2));

  let topY = bottomRight.y + 12;
  if (topY + dockH > window.innerHeight - 12) {
    topY = topLeft.y - dockH - 12;
  }
  if (topY < 12) {
    topY = window.innerHeight - dockH - 16;
  }

  toolbarDock.style.left = `${Math.round(clampedLeft)}px`;
  toolbarDock.style.top = `${Math.round(topY)}px`;
}

function undo(): void {
  const popped = state.annotations.pop();
  if (popped) {
    state.redoStack.push(popped);
    updateToolbarState();
    redraw();
  }
}

function redo(): void {
  const restored = state.redoStack.pop();
  if (restored) {
    state.annotations.push(restored);
    updateToolbarState();
    redraw();
  }
}

function getExportDataUrl(): string | null {
  commitActiveText();
  if (!state.sourceImage) return null;
  return exportAnnotatedPng(state.sourceImage, state.annotations, state.selection);
}

async function handleCopy(): Promise<void> {
  const dataUrl = getExportDataUrl();
  if (!dataUrl) return;

  if (isTauri()) {
    try {
      await tauriInvoke("copy_png_to_clipboard", { base64Png: dataUrl });
      showToast("Copiado al portapapeles");
      window.setTimeout(() => void exitEditor(), 550);
    } catch (err) {
      showToast(`Error al copiar: ${String(err)}`);
    }
  } else {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Copiado al portapapeles");
    } catch {
      showToast("Portapapeles no disponible en este navegador");
    }
  }
}

async function handleSaveAs(): Promise<void> {
  const dataUrl = getExportDataUrl();
  if (!dataUrl) return;

  if (isTauri()) {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const filePath = await save({
        defaultPath: `glasshot_${Date.now()}.png`,
        filters: [{ name: "Imagen PNG", extensions: ["png"] }],
      });
      if (!filePath) return;
      await tauriInvoke<string>("save_png_to_path", {
        base64Png: dataUrl,
        path: filePath,
      });
      showToast("PNG guardado correctamente");
      window.setTimeout(() => void exitEditor(), 600);
    } catch (err) {
      showToast(`Error al guardar: ${String(err)}`);
    }
  } else {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `glasshot_${Date.now()}.png`;
    a.click();
    showToast("PNG descargado");
  }
}

async function handleQuickSave(): Promise<void> {
  const dataUrl = getExportDataUrl();
  if (!dataUrl) return;

  if (isTauri()) {
    try {
      const savedPath = await tauriInvoke<string>("save_png_quick", {
        base64Png: dataUrl,
      });
      showToast(`Guardado en ${savedPath}`);
      window.setTimeout(() => void exitEditor(), 700);
    } catch (err) {
      showToast(`Error en guardado rapido: ${String(err)}`);
    }
  } else {
    await handleSaveAs();
  }
}

async function exitEditor(): Promise<void> {
  commitActiveText();
  state.sourceImage = null;
  state.selection = null;
  state.annotations = [];
  state.redoStack = [];
  if (isTauri()) {
    await tauriInvoke("sleep_to_tray");
  } else {
    renderLauncherShell();
  }
}

// Global keyboard shortcuts inside editor
window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (state.mode !== "editor") return;
  if (activeTextInput && document.activeElement === activeTextInput) return;

  if (e.key === "Escape") {
    e.preventDefault();
    void exitEditor();
    return;
  }

  if (e.ctrlKey && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }

  if (e.ctrlKey && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
    return;
  }

  if (e.ctrlKey && e.key.toLowerCase() === "c") {
    e.preventDefault();
    void handleCopy();
    return;
  }

  if (e.ctrlKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    void handleSaveAs();
    return;
  }

  if ((e.key === "Delete" || e.key === "Backspace") && state.selectedAnnotationId) {
    e.preventDefault();
    const idx = state.annotations.findIndex((a) => a.id === state.selectedAnnotationId);
    if (idx !== -1) {
      const [removed] = state.annotations.splice(idx, 1);
      state.redoStack.push(removed);
      state.selectedAnnotationId = null;
      updateToolbarState();
      redraw();
    }
    return;
  }

  const keyMap: Record<string, ToolType> = {
    v: "move",
    "1": "select",
    "2": "arrow",
    "3": "counter",
    "4": "blur",
    "5": "pixelate",
    "6": "rect",
    "7": "highlight",
    "8": "pen",
    "9": "text",
  };

  const lower = e.key.toLowerCase();
  if (!e.ctrlKey && !e.altKey && keyMap[lower]) {
    state.tool = keyMap[lower];
    updateToolbarState();
  }
});

async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const initialMode = params.get("mode");

  if (isTauri()) {
    try {
      activeShortcutLabel = await tauriInvoke<string>("get_active_shortcut");
    } catch {
      activeShortcutLabel = "Alt+Shift+S";
    }

    if (initialMode === "editor") {
      const payload = await tauriInvoke<ScreenCapturePayload | null>("take_pending_capture");
      if (payload) {
        loadCaptureIntoEditor(payload);
        return;
      }
    }
  }

  renderLauncherShell();
}

void bootstrap();
