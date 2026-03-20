"use client";

import React from "react";
import type { BlockStyle } from "@/types/disk";

interface BlockRendererProps {
  pathD: string;
  style?: BlockStyle | null;
  onClick?: () => void;
  /** 편집 모달용: 큰 미리보기 크기 */
  previewSize?: number;
}

const defaultStyle: BlockStyle = {
  color: "#e0e0e0",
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

const MARGIN_PADDING_MAX = 24;

function mergeStyle(s: BlockStyle | null | undefined): BlockStyle {
  if (!s) return defaultStyle;
  return {
    ...defaultStyle,
    ...s,
    effectLighting: s.effectLighting ?? false,
    effectRoundCorner: s.effectRoundCorner ?? false,
    cornerRoundAmount: Math.min(15, Math.max(0, s.cornerRoundAmount ?? 2)),
    effectDropShadow: s.effectDropShadow ?? false,
    margin: Math.min(MARGIN_PADDING_MAX, Math.max(0, s.margin ?? 0)),
    marginOpacity: Math.min(1, Math.max(0, s.marginOpacity ?? 1)),
    padding: Math.min(MARGIN_PADDING_MAX, Math.max(0, s.padding ?? 0)),
    marginColor: s.marginColor ?? "#e8e8e8",
    paddingColor: s.paddingColor ?? "#e0e0e0",
  };
}

function clampMarginPadding(v: number): number {
  return Math.min(MARGIN_PADDING_MAX, Math.max(0, Math.round(v)));
}

function applyAlphaToHexColor(color: string, alpha: number): string {
  // supports:
  // - #RRGGBB
  // - #RRGGBBAA (AA overrides/combines with `alpha`)
  const m = color.match(/^#?([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) return color;

  const rgbHex = m[1];
  const aHex = m[2];
  const r = parseInt(rgbHex.slice(0, 2), 16);
  const g = parseInt(rgbHex.slice(2, 4), 16);
  const b = parseInt(rgbHex.slice(4, 6), 16);

  const aFromHex = aHex ? parseInt(aHex, 16) / 255 : 1;
  const a = Math.min(1, Math.max(0, aFromHex * alpha));

  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export function BlockRenderer({
  pathD,
  style,
  onClick,
  previewSize,
}: BlockRendererProps) {
  const s = mergeStyle(style);

  const marginR = clampMarginPadding(s.margin);
  const paddingR = clampMarginPadding(s.padding);
  const contentFilter = paddingR > 0 ? `url(#blockErode${paddingR})` : undefined;
  const overlayFilter = contentFilter;

  const pathContent = (
    <>
      {/* 드롭 쉐도우 (맨 아래) */}
      {s.effectDropShadow && (
        <path
          d={pathD}
          fill={s.color}
          filter="url(#blockDropShadow)"
          opacity="1"
          pointerEvents="none"
        />
      )}
      {/* 마진: 블록 바깥쪽 확장 */}
      {marginR > 0 && (
        <path
          d={pathD}
          fill={applyAlphaToHexColor(s.marginColor, s.marginOpacity)}
          filter={`url(#blockDilate${marginR})`}
          pointerEvents="none"
        />
      )}
      {/* 패딩: 블록 경계선 영역 */}
      {paddingR > 0 && (
        <path
          d={pathD}
          fill={s.paddingColor}
          pointerEvents="none"
        />
      )}
      {/* 콘텐츠(기본 + 오버레이) */}
      <g>
        {/* 기본 채우기 (패딩 시 축소, 글로우 시 그룹 필터) */}
        <g filter={s.effectGlow ? "url(#blockGlow)" : undefined}>
          {/* 편집기 십자 정렬: 마진/섀도 레이어 제외한 본체 기하 중심 */}
          <path
            data-block-bounds-primary
            d={pathD}
            fill={getBaseFill(s)}
            filter={contentFilter}
            className={onClick ? "cursor-pointer hover:opacity-90 transition-opacity" : ""}
            onClick={onClick}
          />
        </g>
        {/* 좌상단 광원 효과 */}
        {s.effectLighting && (
          <path
            d={pathD}
            fill="url(#blockLightingOverlay)"
            filter={overlayFilter}
            pointerEvents="none"
          />
        )}
        {/* 3D 입체 효과 */}
        {s.effect3d && (
          <path
            d={pathD}
            fill="url(#block3dOverlay)"
            filter={overlayFilter}
            pointerEvents="none"
          />
        )}
        {/* 계단 효과 */}
        {s.effectStep && (
          <path
            d={pathD}
            fill="url(#blockStepOverlay)"
            filter={overlayFilter}
            pointerEvents="none"
          />
        )}
      </g>
    </>
  );

  const content = (
    <g onClick={onClick} className={onClick ? "cursor-pointer" : ""}>
      {pathContent}
    </g>
  );

  if (previewSize) {
    return (
      <g transform={`scale(${previewSize / 400})`}>
        {content}
      </g>
    );
  }

  return content;
}

function getBaseFill(style: BlockStyle): string {
  if (style.woodTexture !== "none") {
    return `url(#blockWood-${style.woodTexture})`;
  }
  return style.color;
}

BlockRenderer.Definitions = function Definitions() {
  return (
    <>
      <WoodTextureDefs />
      <LightingFilterDefs />
      <Block3dDefs />
      <BlockStepDefs />
      <GlowFilterDefs />
      <DropShadowFilterDefs />
      <RoundCornerFilterDefs />
      <MarginPaddingFilterDefs />
    </>
  );
};

/** 마진(dilate), 패딩(erode) 필터: 1~24px */
function MarginPaddingFilterDefs() {
  return (
    <>
      {Array.from({ length: MARGIN_PADDING_MAX }, (_, i) => {
        const r = i + 1;
        return (
          <React.Fragment key={r}>
            <filter id={`blockDilate${r}`} x="-20%" y="-20%" width="140%" height="140%">
              <feMorphology in="SourceGraphic" operator="dilate" radius={r} result="out" />
            </filter>
            <filter id={`blockErode${r}`} x="-10%" y="-10%" width="120%" height="120%">
              <feMorphology in="SourceGraphic" operator="erode" radius={r} result="out" />
            </filter>
          </React.Fragment>
        );
      })}
    </>
  );
}

/** 이미지 분석: 좌상단 광원, 밝은 하이라이트 → 우하단 어두운 그라데이션 */
function LightingFilterDefs() {
  return (
    <linearGradient
      id="blockLightingOverlay"
      x1="0%"
      y1="0%"
      x2="100%"
      y2="100%"
    >
      <stop offset="0%" stopColor="#fff" stopOpacity="0.45" />
      <stop offset="15%" stopColor="#fff" stopOpacity="0.2" />
      <stop offset="40%" stopColor="#fff" stopOpacity="0.05" />
      <stop offset="100%" stopColor="#000" stopOpacity="0.15" />
    </linearGradient>
  );
}

/** 이미지 분석: 베벨 하이라이트 + 우하단 셀프 그림자 */
function Block3dDefs() {
  return (
    <linearGradient
      id="block3dOverlay"
      x1="0%"
      y1="0%"
      x2="100%"
      y2="100%"
    >
      <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
      <stop offset="25%" stopColor="#fff" stopOpacity="0.2" />
      <stop offset="50%" stopColor="#000" stopOpacity="0" />
      <stop offset="100%" stopColor="#000" stopOpacity="0.25" />
    </linearGradient>
  );
}

function BlockStepDefs() {
  return (
    <linearGradient
      id="blockStepOverlay"
      x1="0%"
      y1="0%"
      x2="100%"
      y2="100%"
    >
      <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
      <stop offset="50%" stopColor="#000" stopOpacity="0" />
      <stop offset="100%" stopColor="#000" stopOpacity="0.2" />
    </linearGradient>
  );
}

function GlowFilterDefs() {
  return (
    <filter id="blockGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  );
}

/** 이미지 분석: 드롭 쉐도우 - 우하단 부드러운 접촉 그림자 */
function DropShadowFilterDefs() {
  return (
    <filter id="blockDropShadow" x="-30%" y="-30%" width="180%" height="180%">
      <feOffset dx="2" dy="3" in="SourceAlpha" result="offset" />
      <feGaussianBlur in="offset" stdDeviation="3" result="blur" />
      <feFlood floodColor="#000" floodOpacity="0.35" result="flood" />
      <feComposite in="flood" in2="blur" operator="in" result="shadow" />
      <feMerge>
        <feMergeNode in="shadow" />
      </feMerge>
    </filter>
  );
}

/** 모서리 라운드 - feMorphology erode/dilate (크기 유지, 모서리만 부드럽게) */
const CORNER_ROUND_MAX = 15;
function RoundCornerFilterDefs() {
  return (
    <>
      {Array.from({ length: CORNER_ROUND_MAX }, (_, i) => {
        const r = i + 1;
        return (
          <filter
            key={r}
            id={`blockRoundCorner${r}`}
            // viewBox/스케일에 영향을 받지 않게 user space 기준으로 동작하도록 지정합니다.
            // morphology는 필터 영역 경계에서 잘릴 수 있어, 충분히 넓은 영역을 미리 할당합니다.
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            x="-1000"
            y="-1000"
            width="2000"
            height="2000"
          >
            <feMorphology in="SourceGraphic" operator="erode" radius={r} result="eroded" />
            <feMorphology in="eroded" operator="dilate" radius={r} result="rounded" />
          </filter>
        );
      })}
    </>
  );
}

/** 이미지 분석: 세밀한 나뭇결, feTurbulence 기반, 매트 마감 */
function WoodTextureDefs() {
  const woods = ["oak", "walnut", "pine", "birch", "cherry", "mahogany"] as const;
  return (
    <>
      {woods.map((wood) => (
        <pattern
          key={wood}
          id={`blockWood-${wood}`}
          patternUnits="userSpaceOnUse"
          width="100"
          height="100"
        >
          <rect width="100" height="100" fill={woodData[wood].base} />
          <g fill="none" stroke={woodData[wood].grain} strokeWidth="0.4" opacity="0.5">
            {[0, 1, 2, 3].map((i) => (
              <ellipse
                key={i}
                cx="50"
                cy="50"
                rx={40 - i * 8}
                ry={2 + i * 0.5}
                transform={`rotate(${i * 15}, 50, 50)`}
              />
            ))}
          </g>
          <rect
            width="100"
            height="100"
            fill={`url(#woodNoise-${wood})`}
            opacity="0.25"
          />
        </pattern>
      ))}
      {woods.map((wood) => (
        <filter key={`noise-${wood}`} id={`woodNoise-${wood}`}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency={woodData[wood].freq}
            numOctaves="3"
            seed="1"
            result="noise"
          />
          <feColorMatrix
            in="noise"
            type="matrix"
            values={`${woodData[wood].r} 0 0 0 0  0 ${woodData[wood].g} 0 0 0  0 0 ${woodData[wood].b} 0 0  0 0 0 0.35 0`}
            result="grain"
          />
        </filter>
      ))}
    </>
  );
}

const woodData: Record<
  string,
  { base: string; grain: string; freq: string; r: number; g: number; b: number }
> = {
  oak: { base: "#c9b896", grain: "#a68b5c", freq: "0.05 0.03", r: 0.65, g: 0.55, b: 0.35 },
  walnut: { base: "#4a3728", grain: "#2d1f14", freq: "0.06 0.02", r: 0.18, g: 0.12, b: 0.08 },
  pine: { base: "#e5d5a8", grain: "#c4a95a", freq: "0.04 0.025", r: 0.76, g: 0.68, b: 0.42 },
  birch: { base: "#ede4d4", grain: "#d0c4a8", freq: "0.045 0.03", r: 0.82, g: 0.78, b: 0.66 },
  cherry: { base: "#b85c58", grain: "#8b3a38", freq: "0.05 0.022", r: 0.45, g: 0.22, b: 0.2 },
  mahogany: { base: "#5c2e28", grain: "#3d1a14", freq: "0.055 0.018", r: 0.22, g: 0.12, b: 0.1 },
};
