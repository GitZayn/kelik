/**
 * Figma REST API node types (spec 3.16) — the subset of the
 * Figma file format the importer reads. Field names follow the
 * Figma API exactly; everything optional because real files
 * omit defaults.
 */

export interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export interface FigmaPaint {
  type: string; // SOLID | GRADIENT_LINEAR | GRADIENT_RADIAL | IMAGE | ...
  visible?: boolean;
  opacity?: number;
  color?: FigmaColor;
  gradientStops?: { position: number; color: FigmaColor }[];
  gradientHandlePositions?: { x: number; y: number }[];
  imageRef?: string;
  blendMode?: string;
}

export interface FigmaEffect {
  type: string; // DROP_SHADOW | INNER_SHADOW | LAYER_BLUR | BACKGROUND_BLUR
  visible?: boolean;
  radius?: number;
  offset?: { x: number; y: number };
  spread?: number;
  color?: FigmaColor;
}

export interface FigmaTypeStyle {
  fontFamily?: string;
  fontPostScriptName?: string;
  fontWeight?: number;
  fontSize?: number;
  lineHeightPx?: number;
  lineHeightPercent?: number;
  letterSpacing?: number;
  textAlignHorizontal?: string; // LEFT | CENTER | RIGHT | JUSTIFIED
}

export interface FigmaNode {
  id: string;
  name: string;
  type: string; // DOCUMENT | CANVAS | FRAME | GROUP | TEXT | RECTANGLE | ...
  visible?: boolean;
  opacity?: number;
  blendMode?: string;
  children?: FigmaNode[];
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number } | null;
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  strokeWeight?: number;
  effects?: FigmaEffect[];
  cornerRadius?: number;
  rectangleCornerRadii?: number[];
  layoutMode?: string; // NONE | HORIZONTAL | VERTICAL
  itemSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  primaryAxisAlignItems?: string; // MIN | CENTER | MAX | SPACE_BETWEEN
  counterAxisAlignItems?: string; // MIN | CENTER | MAX | BASELINE
  characters?: string;
  style?: FigmaTypeStyle;
  characterStyleOverrides?: number[];
}

export interface FigmaFileResponse {
  name?: string;
  document: FigmaNode;
  lastModified?: string;
  version?: string;
}

export interface FigmaImagesResponse {
  err?: string | null;
  images: Record<string, string | null>;
}
