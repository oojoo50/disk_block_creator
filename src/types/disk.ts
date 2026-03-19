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
  /** 모서리 라운드 강도 (0~15, effectRoundCorner가 true일 때 적용) */
  cornerRoundAmount: number;
  effectDropShadow: boolean;
  woodTexture: WoodTextureType;
  /** 마진 (px): 블록 바깥쪽 여백 */
  margin: number;
  /** 마진 투명도 (0~1) */
  marginOpacity: number;
  /** 패딩 (px): 블록 안쪽 여백 */
  padding: number;
  /** 마진 영역 색상 */
  marginColor: string;
  /** 패딩 영역 색상 */
  paddingColor: string;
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
  cornerRoundAmount: 2,
  effectDropShadow: false,
  woodTexture: "none",
  margin: 0,
  marginOpacity: 1,
  padding: 0,
  marginColor: "#e8e8e8",
  paddingColor: "#e0e0e0",
};
