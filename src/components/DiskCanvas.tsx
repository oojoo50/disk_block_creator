"use client";

import { useCallback, useMemo } from "react";
import {
  diskFaceAlignmentRotationDeg,
  polarToSvg,
  roundedSectorPath,
  sectorPath,
} from "@/utils/geometry";
import type { BlockId, BlockStyle } from "@/types/disk";
import { BlockRenderer } from "./BlockRenderer";

const CANVAS_SIZE = 800;
const MAX_R = 380; // 최대 바깥 반지름
const BOUNDARY_STROKE = "#444";
const BOUNDARY_STROKE_WIDTH = 1.5;

export type BackgroundType = "color" | "image";
export interface DiskBackground {
  type: BackgroundType;
  color?: string;
  imageUrl?: string;
}

interface DiskCanvasProps {
  startRadius: number;
  ringCount: number;
  sectorCount: number;
  blockStyles: Map<string, BlockStyle>;
  background: DiskBackground;
  onBlockClick: (id: BlockId) => void;
}

export function DiskCanvas({
  startRadius,
  ringCount,
  sectorCount,
  blockStyles,
  background,
  onBlockClick,
}: DiskCanvasProps) {
  const sectorAngle = 360 / sectorCount;

  const ringRadii = useMemo(() => {
    if (ringCount <= 0) return [];
    const available = MAX_R - startRadius;
    const step = available / ringCount;
    const radii: number[] = [];
    for (let i = 0; i < ringCount; i++) {
      radii.push(startRadius + step * (i + 1));
    }
    return radii;
  }, [startRadius, ringCount]);

  const blockKey = useCallback(
    (ringIndex: number, sectorIndex: number) =>
      `${ringIndex}-${sectorIndex}`,
    []
  );

  return (
    <svg
      width={CANVAS_SIZE}
      height={CANVAS_SIZE}
      viewBox={`${-CANVAS_SIZE / 2} ${-CANVAS_SIZE / 2} ${CANVAS_SIZE} ${CANVAS_SIZE}`}
      className="border border-gray-300 rounded-lg shadow-md overflow-hidden"
    >
      <defs>
        <BlockRenderer.Definitions />
        {background.type === "image" && background.imageUrl && (
          <clipPath id="diskClip">
            <circle r={MAX_R} />
          </clipPath>
        )}
      </defs>

      {/* 배경 */}
      {background.type === "color" && (
        <circle r={MAX_R} fill={background.color ?? "#fff"} />
      )}
      {background.type === "image" && background.imageUrl && (
        <circle r={MAX_R} fill="#fff" />
      )}
      {background.type === "image" && background.imageUrl && (
        <g clipPath="url(#diskClip)">
          <image
            href={background.imageUrl}
            x={-MAX_R}
            y={-MAX_R}
            width={MAX_R * 2}
            height={MAX_R * 2}
            preserveAspectRatio="xMidYMid slice"
          />
        </g>
      )}

      {/*
        면 기준 방위: 섹터 중앙이 동(0°)·북(90°) 등에 오도록 전체를 반 섹터 각만큼 회전.
        (선 기준이면 방사선이 정각에 놓이고, 면 기준이면 정각이 섹터 면의 중심에 옴)
      */}
      <g transform={`rotate(${diskFaceAlignmentRotationDeg(sectorAngle)})`}>
        {/* 블록들 */}
        {ringRadii.map((outerR, ringIndex) => {
          const innerR = ringIndex === 0 ? startRadius : ringRadii[ringIndex - 1];
          return Array.from({ length: sectorCount }, (_, sectorIndex) => {
            const startAngle = sectorIndex * sectorAngle;
            const endAngle = startAngle + sectorAngle;
            const key = blockKey(ringIndex, sectorIndex);
            const style = blockStyles.get(key);
            const pathD = style?.effectRoundCorner
              ? roundedSectorPath(innerR, outerR, startAngle, endAngle, style.cornerRoundAmount ?? 2)
              : sectorPath(innerR, outerR, startAngle, endAngle);

            return (
              <BlockRenderer
                key={key}
                pathD={pathD}
                style={style}
                onClick={() => onBlockClick({ ringIndex, sectorIndex })}
              />
            );
          });
        })}

        {/* 링·섹터 경계선 (블록 위에 그려서 보이게) - 실선 */}
        <g stroke={BOUNDARY_STROKE} strokeWidth={BOUNDARY_STROKE_WIDTH} fill="none">
          {/* 기준 원 (시작 반지름) */}
          <circle r={startRadius} />
          {/* 링 원 */}
          {ringRadii.map((r, i) => (
            <circle key={`ring-${i}`} r={r} />
          ))}
          {/* 섹터 방사선 */}
          {Array.from({ length: sectorCount }, (_, i) => {
            const angle = i * sectorAngle;
            const p = polarToSvg(MAX_R, angle);
            return (
              <line key={`sector-${i}`} x1="0" y1="0" x2={p.x} y2={p.y} />
            );
          })}
        </g>
      </g>
    </svg>
  );
}
