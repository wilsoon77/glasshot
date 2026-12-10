import type { Annotation, Point, Rect } from "./types";

export function normalizeRect(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(b.x - a.x);
  const h = Math.abs(b.y - a.y);
  return { x, y, w, h };
}

export function renderAnnotations(
  ctx: CanvasRenderingContext2D,
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  annotations: Annotation[],
  offsetX = 0,
  offsetY = 0,
): void {
  // Pass 1: Privacy filters (blur & pixelate) first so arrows/text/numbers can be drawn cleanly on top
  for (const item of annotations) {
    if (item.type === "blur") {
      drawBlur(ctx, sourceImage, item.rect, item.radius, offsetX, offsetY);
    } else if (item.type === "pixelate") {
      drawPixelate(ctx, sourceImage, item.rect, item.blockSize, offsetX, offsetY);
    }
  }

  // Pass 2: Highlights (translucent, below sharp vector strokes)
  for (const item of annotations) {
    if (item.type === "highlight") {
      drawHighlight(ctx, item.rect, item.color, offsetX, offsetY);
    }
  }

  // Pass 3: Crisp vector annotations (rect, pen, arrow, counter, text)
  for (const item of annotations) {
    switch (item.type) {
      case "rect":
        drawRect(ctx, item.rect, item.color, item.strokeWidth, offsetX, offsetY);
        break;
      case "pen":
        drawPen(ctx, item.points, item.color, item.strokeWidth, offsetX, offsetY);
        break;
      case "arrow":
        drawArrow(ctx, item.start, item.end, item.color, item.strokeWidth, offsetX, offsetY);
        break;
      case "counter":
        drawCounter(
          ctx,
          item.value,
          item.center,
          item.tail,
          item.color,
          item.strokeWidth,
          offsetX,
          offsetY,
        );
        break;
      case "text":
        drawText(ctx, item.position, item.text, item.color, item.fontSize, offsetX, offsetY);
        break;
      default:
        break;
    }
  }
}

function drawBlur(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  rect: Rect,
  radius: number,
  ox: number,
  oy: number,
): void {
  if (rect.w < 2 || rect.h < 2) return;
  const dx = rect.x - ox;
  const dy = rect.y - oy;
  const pad = Math.ceil(radius * 2);

  // Use an offscreen canvas with padding so blur edges never fade to transparent
  const off = document.createElement("canvas");
  off.width = Math.max(1, Math.ceil(rect.w + pad * 2));
  off.height = Math.max(1, Math.ceil(rect.h + pad * 2));
  const octx = off.getContext("2d");
  if (!octx) return;

  octx.filter = `blur(${radius}px)`;
  octx.drawImage(
    source,
    rect.x - pad,
    rect.y - pad,
    rect.w + pad * 2,
    rect.h + pad * 2,
    0,
    0,
    off.width,
    off.height,
  );

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(dx, dy, rect.w, rect.h, 6);
  ctx.clip();
  ctx.drawImage(off, pad, pad, rect.w, rect.h, dx, dy, rect.w, rect.h);
  ctx.restore();
}

function drawPixelate(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  rect: Rect,
  blockSize: number,
  ox: number,
  oy: number,
): void {
  if (rect.w < 2 || rect.h < 2) return;
  const dx = rect.x - ox;
  const dy = rect.y - oy;
  const step = Math.max(4, blockSize);
  const sw = Math.max(1, Math.round(rect.w / step));
  const sh = Math.max(1, Math.round(rect.h / step));

  const tiny = document.createElement("canvas");
  tiny.width = sw;
  tiny.height = sh;
  const tctx = tiny.getContext("2d");
  if (!tctx) return;

  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, sw, sh);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(dx, dy, rect.w, rect.h, 4);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, sw, sh, dx, dy, rect.w, rect.h);
  ctx.restore();
}

function drawHighlight(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  color: string,
  ox: number,
  oy: number,
): void {
  if (rect.w < 2 || rect.h < 2) return;
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(rect.x - ox, rect.y - oy, rect.w, rect.h, 4);
  ctx.fill();
  ctx.restore();
}

function drawRect(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  color: string,
  strokeWidth: number,
  ox: number,
  oy: number,
): void {
  if (rect.w < 2 || rect.h < 2) return;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.beginPath();
  ctx.roundRect(rect.x - ox, rect.y - oy, rect.w, rect.h, 6);
  ctx.stroke();
  ctx.restore();
}

function drawPen(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  strokeWidth: number,
  ox: number,
  oy: number,
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = 4;
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  ctx.moveTo(points[0].x - ox, points[0].y - oy);
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2 - ox;
    const midY = (points[i].y + points[i + 1].y) / 2 - oy;
    ctx.quadraticCurveTo(points[i].x - ox, points[i].y - oy, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x - ox, last.y - oy);
  ctx.stroke();
  ctx.restore();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: string,
  strokeWidth: number,
  ox: number,
  oy: number,
): void {
  const sx = start.x - ox;
  const sy = start.y - oy;
  const ex = end.x - ox;
  const ey = end.y - oy;
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.max(16, strokeWidth * 3.6);
  const headSpread = Math.PI / 6.5;
  const shaftEndX = ex - Math.cos(angle) * (headLen * 0.72);
  const shaftEndY = ey - Math.sin(angle) * (headLen * 0.72);

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  // Tapered shaft
  const tailHalf = Math.max(1.4, strokeWidth * 0.32);
  const neckHalf = Math.max(2.6, strokeWidth * 0.62);
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(sx + perpX * tailHalf, sy + perpY * tailHalf);
  ctx.lineTo(shaftEndX + perpX * neckHalf, shaftEndY + perpY * neckHalf);
  ctx.lineTo(
    ex - headLen * Math.cos(angle - headSpread),
    ey - headLen * Math.sin(angle - headSpread),
  );
  ctx.lineTo(ex, ey);
  ctx.lineTo(
    ex - headLen * Math.cos(angle + headSpread),
    ey - headLen * Math.sin(angle + headSpread),
  );
  ctx.lineTo(shaftEndX - perpX * neckHalf, shaftEndY - perpY * neckHalf);
  ctx.lineTo(sx - perpX * tailHalf, sy - perpY * tailHalf);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCounter(
  ctx: CanvasRenderingContext2D,
  value: number,
  center: Point,
  tail: Point | undefined,
  color: string,
  strokeWidth: number,
  ox: number,
  oy: number,
): void {
  const cx = center.x - ox;
  const cy = center.y - oy;
  const radius = Math.max(15, 11 + strokeWidth * 1.4);

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;

  // Optional pointer tail if user dragged the counter
  if (tail) {
    const tx = tail.x - ox;
    const ty = tail.y - oy;
    const dist = Math.hypot(tx - cx, ty - cy);
    if (dist > radius + 6) {
      const angle = Math.atan2(ty - cy, tx - cx);
      const spread = 0.36;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(
        cx + Math.cos(angle + spread) * (radius * 0.88),
        cy + Math.sin(angle + spread) * (radius * 0.88),
      );
      ctx.lineTo(
        cx + Math.cos(angle - spread) * (radius * 0.88),
        cy + Math.sin(angle - spread) * (radius * 0.88),
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  // Badge circle
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle crisp white rim
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Numeral
  const isLightFill =
    color.toUpperCase() === "#FFFFFF" || color.toUpperCase() === "#FFD60A";
  ctx.fillStyle = isLightFill ? "#111827" : "#FFFFFF";
  ctx.font = `700 ${Math.round(radius * 1.05)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(value), cx, cy + 1);
  ctx.restore();
}

function drawText(
  ctx: CanvasRenderingContext2D,
  position: Point,
  text: string,
  color: string,
  fontSize: number,
  ox: number,
  oy: number,
): void {
  if (!text.trim()) return;
  const x = position.x - ox;
  const y = position.y - oy;
  const lines = text.split("\n");
  const lineHeight = fontSize * 1.25;

  ctx.save();
  ctx.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";

  const isDarkText = color.toUpperCase() === "#111827";
  const haloColor = isDarkText
    ? "rgba(255, 255, 255, 0.85)"
    : "rgba(10, 14, 24, 0.72)";

  lines.forEach((line, idx) => {
    const ly = y + idx * lineHeight;
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = Math.max(3, fontSize * 0.16);
    ctx.strokeText(line, x, ly);

    ctx.fillStyle = color;
    ctx.fillText(line, x, ly);
  });

  ctx.restore();
}

export function exportAnnotatedPng(
  sourceImage: HTMLImageElement,
  annotations: Annotation[],
  cropRect: Rect | null,
): string {
  const rx = cropRect ? Math.max(0, Math.round(cropRect.x)) : 0;
  const ry = cropRect ? Math.max(0, Math.round(cropRect.y)) : 0;
  const rw = cropRect
    ? Math.max(1, Math.min(sourceImage.naturalWidth - rx, Math.round(cropRect.w)))
    : sourceImage.naturalWidth;
  const rh = cropRect
    ? Math.max(1, Math.min(sourceImage.naturalHeight - ry, Math.round(cropRect.h)))
    : sourceImage.naturalHeight;

  const out = document.createElement("canvas");
  out.width = rw;
  out.height = rh;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("No se pudo inicializar el canvas de exportacion");

  ctx.drawImage(sourceImage, rx, ry, rw, rh, 0, 0, rw, rh);
  renderAnnotations(ctx, sourceImage, annotations, rx, ry);

  return out.toDataURL("image/png");
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-4) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function getAnnotationBounds(ctx: CanvasRenderingContext2D, a: Annotation): Rect {
  switch (a.type) {
    case "blur":
    case "pixelate":
    case "rect":
    case "highlight":
      return { ...a.rect };
    case "arrow": {
      const pad = Math.max(12, a.strokeWidth * 2.5);
      const minX = Math.min(a.start.x, a.end.x) - pad;
      const minY = Math.min(a.start.y, a.end.y) - pad;
      const maxX = Math.max(a.start.x, a.end.x) + pad;
      const maxY = Math.max(a.start.y, a.end.y) + pad;
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
    case "counter": {
      const r = Math.max(15, 11 + a.strokeWidth * 1.4) + 4;
      let minX = a.center.x - r;
      let minY = a.center.y - r;
      let maxX = a.center.x + r;
      let maxY = a.center.y + r;
      if (a.tail) {
        minX = Math.min(minX, a.tail.x - 6);
        minY = Math.min(minY, a.tail.y - 6);
        maxX = Math.max(maxX, a.tail.x + 6);
        maxY = Math.max(maxY, a.tail.y + 6);
      }
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
    case "pen": {
      if (a.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of a.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = Math.max(8, a.strokeWidth + 4);
      return {
        x: minX - pad,
        y: minY - pad,
        w: maxX - minX + pad * 2,
        h: maxY - minY + pad * 2,
      };
    }
    case "text": {
      ctx.save();
      ctx.font = `600 ${a.fontSize}px "Segoe UI", system-ui, sans-serif`;
      const lines = a.text.split("\n");
      let maxW = 24;
      for (const line of lines) {
        const w = ctx.measureText(line).width;
        if (w > maxW) maxW = w;
      }
      ctx.restore();
      const lineH = a.fontSize * 1.25;
      const pad = 6;
      return {
        x: a.position.x - pad,
        y: a.position.y - pad,
        w: maxW + pad * 2,
        h: lines.length * lineH + pad * 2,
      };
    }
  }
}

export function hitTestAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: Annotation[],
  pt: Point,
): Annotation | null {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const a = annotations[i];
    if (a.type === "arrow") {
      if (distToSegment(pt, a.start, a.end) <= Math.max(14, a.strokeWidth * 2.5)) {
        return a;
      }
      continue;
    }
    if (a.type === "pen") {
      const tol = Math.max(12, a.strokeWidth * 2);
      for (let j = 0; j < a.points.length - 1; j++) {
        if (distToSegment(pt, a.points[j], a.points[j + 1]) <= tol) {
          return a;
        }
      }
      continue;
    }
    const b = getAnnotationBounds(ctx, a);
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
      return a;
    }
  }
  return null;
}

export function translateAnnotation(a: Annotation, dx: number, dy: number): void {
  switch (a.type) {
    case "blur":
    case "pixelate":
    case "rect":
    case "highlight":
      a.rect.x += dx;
      a.rect.y += dy;
      break;
    case "arrow":
      a.start.x += dx;
      a.start.y += dy;
      a.end.x += dx;
      a.end.y += dy;
      break;
    case "counter":
      a.center.x += dx;
      a.center.y += dy;
      if (a.tail) {
        a.tail.x += dx;
        a.tail.y += dy;
      }
      break;
    case "pen":
      for (const p of a.points) {
        p.x += dx;
        p.y += dy;
      }
      break;
    case "text":
      a.position.x += dx;
      a.position.y += dy;
      break;
  }
}

export function drawAnnotationSelectionBox(
  ctx: CanvasRenderingContext2D,
  a: Annotation,
  scaleFactor: number,
): void {
  const b = getAnnotationBounds(ctx, a);
  ctx.save();
  ctx.strokeStyle = "rgba(56, 189, 248, 0.95)";
  ctx.lineWidth = Math.max(1.5, scaleFactor * 1.4);
  ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);
  ctx.beginPath();
  ctx.roundRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6, 6);
  ctx.stroke();
  ctx.restore();
}
