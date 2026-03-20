import type { BlockId } from "@/types/disk";

/** 로컬 저장소 키 (블록 스타일 키와 분리) */
export const BLOCK_PREVIEW_PAN_STORAGE_KEY = "disk-block-creator:blockPreviewPan";

export const PREVIEW_PAN_X_MIN = -280;
export const PREVIEW_PAN_X_MAX = 280;
export const PREVIEW_PAN_Y_MIN = -280;
export const PREVIEW_PAN_Y_MAX = 280;

export type BlockPreviewPan = { x: number; y: number };

const STORAGE_VERSION = 1;

type StoredPayload = {
  v: number;
  pans: Record<string, unknown>;
};

export function blockKeyForPreviewPan(id: BlockId): string {
  return `${id.ringIndex}-${id.sectorIndex}`;
}

function clampPan(p: BlockPreviewPan): BlockPreviewPan {
  return {
    x: Math.min(
      PREVIEW_PAN_X_MAX,
      Math.max(PREVIEW_PAN_X_MIN, Math.round(Number.isFinite(p.x) ? p.x : 0))
    ),
    y: Math.min(
      PREVIEW_PAN_Y_MAX,
      Math.max(PREVIEW_PAN_Y_MIN, Math.round(Number.isFinite(p.y) ? p.y : 0))
    ),
  };
}

function revivePanEntry(value: unknown): BlockPreviewPan | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  const x = typeof o.x === "number" && Number.isFinite(o.x) ? o.x : 0;
  const y = typeof o.y === "number" && Number.isFinite(o.y) ? o.y : 0;
  return clampPan({ x, y });
}

export function loadBlockPreviewPanFromLocalStorage(): Map<string, BlockPreviewPan> {
  if (typeof window === "undefined") return new Map();
  try {
    const raw = localStorage.getItem(BLOCK_PREVIEW_PAN_STORAGE_KEY);
    if (!raw) return new Map();
    const data = JSON.parse(raw) as StoredPayload;
    if (!data || typeof data !== "object") return new Map();
    /* v 누락(초기 구현)도 허용, 다른 버전은 무시 */
    if (data.v !== undefined && data.v !== STORAGE_VERSION) return new Map();
    const pans = data.pans;
    if (!pans || typeof pans !== "object") return new Map();
    const map = new Map<string, BlockPreviewPan>();
    for (const [key, value] of Object.entries(pans)) {
      if (typeof key !== "string" || !/^\d+-\d+$/.test(key)) continue;
      const p = revivePanEntry(value);
      if (p) map.set(key, p);
    }
    return map;
  } catch {
    return new Map();
  }
}

export function saveBlockPreviewPanToLocalStorage(map: Map<string, BlockPreviewPan>): void {
  if (typeof window === "undefined") return;
  try {
    const pans: Record<string, BlockPreviewPan> = {};
    for (const [k, v] of map) {
      pans[k] = clampPan(v);
    }
    const payload: StoredPayload = { v: STORAGE_VERSION, pans };
    localStorage.setItem(BLOCK_PREVIEW_PAN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 용량 초과 등
  }
}

/** 블록별 저장된 미리보기 이동값 (없으면 0,0) */
export function loadPanForBlock(id: BlockId): BlockPreviewPan {
  const map = loadBlockPreviewPanFromLocalStorage();
  return map.get(blockKeyForPreviewPan(id)) ?? { x: 0, y: 0 };
}

/** 한 블록의 pan만 갱신해 저장 (다른 블록 키는 유지) */
export function savePanForBlock(id: BlockId, pan: BlockPreviewPan): void {
  const map = loadBlockPreviewPanFromLocalStorage();
  map.set(blockKeyForPreviewPan(id), clampPan(pan));
  saveBlockPreviewPanToLocalStorage(map);
}
