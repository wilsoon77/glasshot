export type ToolType =
  | "move"
  | "select"
  | "arrow"
  | "counter"
  | "blur"
  | "pixelate"
  | "rect"
  | "highlight"
  | "pen"
  | "text";

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BaseAnnotation {
  id: string;
  color: string;
  strokeWidth: number;
}

export interface ArrowAnnotation extends BaseAnnotation {
  type: "arrow";
  start: Point;
  end: Point;
}

export interface CounterAnnotation extends BaseAnnotation {
  type: "counter";
  value: number;
  center: Point;
  tail?: Point;
}

export interface BlurAnnotation extends BaseAnnotation {
  type: "blur";
  rect: Rect;
  radius: number;
}

export interface PixelateAnnotation extends BaseAnnotation {
  type: "pixelate";
  rect: Rect;
  blockSize: number;
}

export interface RectAnnotation extends BaseAnnotation {
  type: "rect";
  rect: Rect;
}

export interface HighlightAnnotation extends BaseAnnotation {
  type: "highlight";
  rect: Rect;
}

export interface PenAnnotation extends BaseAnnotation {
  type: "pen";
  points: Point[];
}

export interface TextAnnotation extends BaseAnnotation {
  type: "text";
  position: Point;
  text: string;
  fontSize: number;
}

export type Annotation =
  | ArrowAnnotation
  | CounterAnnotation
  | BlurAnnotation
  | PixelateAnnotation
  | RectAnnotation
  | HighlightAnnotation
  | PenAnnotation
  | TextAnnotation;

export interface ScreenCapturePayload {
  width: number;
  height: number;
  dataUrl: string;
}

export const PALETTE_COLORS = [
  "#FF3B5C",
  "#0A84FF",
  "#30D158",
  "#FFD60A",
  "#BF5AF2",
  "#FF9F0A",
  "#FFFFFF",
  "#111827",
] as const;

export const STROKE_SIZES = [
  { label: "S", value: 3 },
  { label: "M", value: 5 },
  { label: "L", value: 8 },
] as const;
