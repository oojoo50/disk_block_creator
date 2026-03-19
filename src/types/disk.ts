/**
 * 블록별 편집 상태
 * 이미지 분석: 나무재질, 좌상단 광원, 모서리 라운드, 입체(베벨/그림자)
 */
export interface BlockStyle {
  color: string;
  effect3d: boolean;
  effectGlow: boolean;
  effectStep: boolean;
  effectLighting: boolean;
  effectRoundCorner: boolean;
  effectDropShadow: boolean;
  woodTexture: WoodTextureType;
}

export type WoodTextureType = "none" | "oak" | "walnut" | "pine" | "birch" | "cherry" | "mahogany";

/**
 * 블록 위치 (링 인덱스, 섹터 인덱스)
 */
export interface BlockId {
  ringIndex: number;
  sectorIndex: number;
}

export const DEFAULT_BLOCK_STYLE: BlockStyle = {
  color: "#8b7355",
  effect3d: false,
  effectGlow: false,
  effectStep: false,
  effectLighting: false,
  effectRoundCorner: false,
  effectDropShadow: false,
  woodTexture: "none",
};
