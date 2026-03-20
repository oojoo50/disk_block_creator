import type { BlockStyle, WoodTextureType } from "@/types/disk";
import { DEFAULT_BLOCK_STYLE } from "@/types/disk";

/** 로컬 저장소 키 (앱 도메인과 충돌 방지) */
export const BLOCK_STYLES_STORAGE_KEY = "disk-block-creator:blockStyles";

const STORAGE_VERSION = 1;

const WOOD_TEXTURES: WoodTextureType[] = [
  "none",
  "oak",
  "walnut",
  "pine",
  "birch",
  "cherry",
  "mahogany",
];

type StoredPayload = {
  v: number;
  styles: Record<string, unknown>;
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/**
 * localStorage에서 읽은 객체를 BlockStyle로 복원합니다.
 * 누락·잘못된 필드는 DEFAULT_BLOCK_STYLE으로 채웁니다.
 */
export function reviveBlockStyle(input: unknown): BlockStyle {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_BLOCK_STYLE };
  }
  const o = input as Record<string, unknown>;
  const s: BlockStyle = { ...DEFAULT_BLOCK_STYLE };

  if (typeof o.color === "string") s.color = o.color;
  if (typeof o.effect3d === "boolean") s.effect3d = o.effect3d;
  if (typeof o.effectGlow === "boolean") s.effectGlow = o.effectGlow;
  if (typeof o.effectStep === "boolean") s.effectStep = o.effectStep;
  if (typeof o.effectLighting === "boolean") s.effectLighting = o.effectLighting;
  if (typeof o.effectRoundCorner === "boolean") s.effectRoundCorner = o.effectRoundCorner;
  if (typeof o.effectDropShadow === "boolean") s.effectDropShadow = o.effectDropShadow;

  if (typeof o.cornerRoundAmount === "number" && Number.isFinite(o.cornerRoundAmount)) {
    s.cornerRoundAmount = clamp(Math.round(o.cornerRoundAmount), 0, 15);
  }
  if (typeof o.margin === "number" && Number.isFinite(o.margin)) {
    s.margin = clamp(Math.round(o.margin), 0, 24);
  }
  if (typeof o.padding === "number" && Number.isFinite(o.padding)) {
    s.padding = clamp(Math.round(o.padding), 0, 24);
  }
  if (typeof o.marginOpacity === "number" && Number.isFinite(o.marginOpacity)) {
    s.marginOpacity = clamp(o.marginOpacity, 0, 1);
  }
  if (typeof o.marginColor === "string") s.marginColor = o.marginColor;
  if (typeof o.paddingColor === "string") s.paddingColor = o.paddingColor;

  if (typeof o.woodTexture === "string" && WOOD_TEXTURES.includes(o.woodTexture as WoodTextureType)) {
    s.woodTexture = o.woodTexture as WoodTextureType;
  }

  return s;
}

export function loadBlockStylesFromLocalStorage(): Map<string, BlockStyle> {
  if (typeof window === "undefined") return new Map();
  try {
    const raw = localStorage.getItem(BLOCK_STYLES_STORAGE_KEY);
    if (!raw) return new Map();
    const data = JSON.parse(raw) as StoredPayload;
    if (!data || typeof data !== "object") return new Map();

    const styles = data.styles;
    if (!styles || typeof styles !== "object") return new Map();

    const map = new Map<string, BlockStyle>();
    for (const [key, value] of Object.entries(styles)) {
      if (typeof key !== "string" || !/^\d+-\d+$/.test(key)) continue;
      map.set(key, reviveBlockStyle(value));
    }
    return map;
  } catch {
    return new Map();
  }
}

export function saveBlockStylesToLocalStorage(map: Map<string, BlockStyle>): void {
  if (typeof window === "undefined") return;
  try {
    const styles = Object.fromEntries(map);
    const payload: StoredPayload = { v: STORAGE_VERSION, styles };
    localStorage.setItem(BLOCK_STYLES_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 용량 초과 등 — 무시
  }
}
