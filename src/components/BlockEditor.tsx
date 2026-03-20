"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  computeTightCropViewBoxAroundCenter,
  cornerRoundMaxForSector,
  diskFaceAlignmentRotationDeg,
  roundedSectorPath,
  sectorBBox,
  sectorPath,
  sectorVisualCenterWorld,
} from "@/utils/geometry";
import type { BlockId, BlockStyle, WoodTextureType } from "@/types/disk";
import { BlockRenderer } from "./BlockRenderer";
import { DEFAULT_BLOCK_STYLE } from "@/types/disk";

/** PNG·미리보기에 포함될 필터(글로우·그림자·마진 확장) 여유 */
function computeExportExtraRadius(style: BlockStyle): number {
  let e = 2;
  if (style.effectGlow) e += 6;
  if (style.effectDropShadow) e += 12;
  if ((style.margin ?? 0) > 0) e += style.margin!;
  return e;
}

interface BlockEditorProps {
  blockId: BlockId;
  blockStyle: BlockStyle;
  startRadius: number;
  ringCount: number;
  sectorCount: number;
  maxR: number;
  onSave: (style: BlockStyle) => void;
  onClose: () => void;
}

export function BlockEditor({
  blockId,
  blockStyle,
  startRadius,
  ringCount,
  sectorCount,
  maxR,
  onSave,
  onClose,
}: BlockEditorProps) {
  const [style, setStyle] = useState<BlockStyle>(() => ({
    ...DEFAULT_BLOCK_STYLE,
    ...blockStyle,
    effectLighting: blockStyle.effectLighting ?? false,
    effectRoundCorner: blockStyle.effectRoundCorner ?? false,
    cornerRoundAmount: blockStyle.cornerRoundAmount ?? 2,
    effectDropShadow: blockStyle.effectDropShadow ?? false,
    margin: blockStyle.margin ?? 0,
    marginOpacity: blockStyle.marginOpacity ?? 1,
    padding: blockStyle.padding ?? 0,
    marginColor: blockStyle.marginColor ?? "#e8e8e8",
    paddingColor: blockStyle.paddingColor ?? "#e0e0e0",
  }));
  const previewRef = useRef<HTMLDivElement>(null);

  const sectorAngle = 360 / sectorCount;
  const available = maxR - startRadius;
  const step = ringCount > 0 ? available / ringCount : 0;
  const ringRadii: number[] = [];
  for (let i = 0; i < ringCount; i++) {
    ringRadii.push(startRadius + step * (i + 1));
  }

  const outerR = ringRadii[blockId.ringIndex] ?? maxR;
  const innerR =
    blockId.ringIndex === 0 ? startRadius : ringRadii[blockId.ringIndex - 1] ?? startRadius;
  const startAngle = blockId.sectorIndex * sectorAngle;
  const endAngle = startAngle + sectorAngle;
  const cornerRoundCap = useMemo(() => {
    return cornerRoundMaxForSector(innerR, outerR, sectorAngle, 15);
  }, [innerR, outerR, sectorAngle]);

  const effectiveCornerRound = style.effectRoundCorner
    ? Math.min(style.cornerRoundAmount ?? 2, cornerRoundCap)
    : 0;

  const pathD = style.effectRoundCorner
    ? roundedSectorPath(innerR, outerR, startAngle, endAngle, effectiveCornerRound)
    : sectorPath(innerR, outerR, startAngle, endAngle);

  const measurePathRef = useRef<SVGPathElement | null>(null);
  const [cropRect, setCropRect] = useState(() => {
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    const center = sectorVisualCenterWorld(
      innerR,
      outerR,
      startAngle,
      endAngle,
      rot
    );
    return computeTightCropViewBoxAroundCenter(
      sectorBBox(innerR, outerR, startAngle, endAngle),
      rot,
      computeExportExtraRadius(style),
      center
    );
  });

  useLayoutEffect(() => {
    const el = measurePathRef.current;
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    const pad = computeExportExtraRadius(style);
    const center = sectorVisualCenterWorld(innerR, outerR, startAngle, endAngle, rot);
    const box = el
      ? (() => {
          const bb = el.getBBox();
          return { x: bb.x, y: bb.y, width: bb.width, height: bb.height };
        })()
      : sectorBBox(innerR, outerR, startAngle, endAngle);
    setCropRect(computeTightCropViewBoxAroundCenter(box, rot, pad, center));
  }, [
    pathD,
    innerR,
    outerR,
    startAngle,
    endAngle,
    sectorAngle,
    style.effectGlow,
    style.effectDropShadow,
    style.margin,
  ]);

  const handleColorChange = useCallback((color: string) => {
    setStyle((s) => ({ ...s, color }));
  }, []);

  const handleRgbChange = useCallback(
    (r: number, g: number, b: number) => {
      const hex =
        "#" +
        [r, g, b]
          .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0"))
          .join("");
      setStyle((s) => ({ ...s, color: hex }));
    },
    []
  );

  const handleDownload = useCallback(async () => {
    if (!previewRef.current) return;

    const svgEl = previewRef.current.querySelector("svg");
    if (!svgEl) return;

    const ns = "http://www.w3.org/2000/svg";
    const tempSvg = document.createElementNS(ns, "svg");
    tempSvg.setAttribute("viewBox", "-400 -400 800 800");
    const tempPath = document.createElementNS(ns, "path");
    tempPath.setAttribute("d", pathD);
    tempSvg.appendChild(tempPath);
    tempSvg.style.position = "absolute";
    tempSvg.style.left = "-9999px";
    document.body.appendChild(tempSvg);

    const bbox = tempPath.getBBox();
    document.body.removeChild(tempSvg);

    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    const extra = computeExportExtraRadius(style);
    const center = sectorVisualCenterWorld(innerR, outerR, startAngle, endAngle, rot);
    const { x, y, w, h } = computeTightCropViewBoxAroundCenter(
      { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
      rot,
      extra,
      center
    );

    const clone = svgEl.cloneNode(true) as SVGElement;
    clone.querySelectorAll('[data-editor-only="true"]').forEach((el) => el.remove());
    clone.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    const outW = Math.ceil(w);
    const outH = Math.ceil(h);
    clone.setAttribute("width", String(outW));
    clone.setAttribute("height", String(outH));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const svgData = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    await new Promise<void>((resolve, reject) => {
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = reject;
      img.src = url;
    });

    const pngUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `block-r${blockId.ringIndex}-s${blockId.sectorIndex}.png`;
    a.click();
  }, [
    blockId,
    pathD,
    sectorAngle,
    innerR,
    outerR,
    startAngle,
    endAngle,
    style.effectGlow,
    style.effectDropShadow,
    style.margin,
  ]);

  /** 크롭 영역 중심 — 편집용 십자(다운로드 PNG에는 미포함) */
  const cropCx = cropRect.x + cropRect.w / 2;
  const cropCy = cropRect.y + cropRect.h / 2;
  const crossArm = Math.max(8, Math.min(cropRect.w, cropRect.h) * 0.05);

  const rgb = parseRgb(style.color);
  const rgbMargin = parseRgb(style.marginColor ?? "#e8e8e8");
  const rgbPadding = parseRgb(style.paddingColor ?? "#e0e0e0");

  const handleMarginColorRgb = useCallback(
    (r: number, g: number, b: number) => {
      const hex =
        "#" +
        [r, g, b]
          .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0"))
          .join("");
      setStyle((s) => ({ ...s, marginColor: hex }));
    },
    []
  );

  const handlePaddingColorRgb = useCallback(
    (r: number, g: number, b: number) => {
      const hex =
        "#" +
        [r, g, b]
          .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0"))
          .join("");
      setStyle((s) => ({ ...s, paddingColor: hex }));
    },
    []
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-6 shadow-2xl dark:bg-gray-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">블록 편집 (링 {blockId.ringIndex + 1}, 섹터 {blockId.sectorIndex + 1})</h2>
          <button
            onClick={onClose}
            className="rounded p-2 text-gray-500 hover:bg-gray-200 hover:text-gray-800 dark:hover:bg-gray-700"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* 블록 미리보기 - 바운딩 박스 기준 크기 */}
        <div
          ref={previewRef}
          className="mb-6 flex w-full justify-center rounded-lg bg-[linear-gradient(45deg,#808080_25%,transparent_25%),linear-gradient(-45deg,#808080_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#808080_75%),linear-gradient(-45deg,transparent_75%,#808080_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0px] bg-[#c0c0c0] p-4"
        >
          <svg
            className="h-auto w-full max-h-[min(65vh,580px)]"
            style={{ aspectRatio: `${cropRect.w} / ${cropRect.h}` }}
            viewBox={`${cropRect.x} ${cropRect.y} ${cropRect.w} ${cropRect.h}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <BlockRenderer.Definitions />
            </defs>
            {/* 로컬 좌표 기준 path bbox 측정 (회전 그룹 밖 = path와 동일 좌표계) */}
            <path
              ref={measurePathRef}
              data-editor-only="true"
              d={pathD}
              fill="none"
              stroke="none"
              opacity={0}
              pointerEvents="none"
              aria-hidden
            />
            <g transform={`rotate(${diskFaceAlignmentRotationDeg(sectorAngle)})`}>
              <BlockRenderer pathD={pathD} style={style} />
            </g>
            {/* PNG와 동일한 최소 크롭 영역 — 다운로드 시 제거 */}
            <rect
              data-editor-only="true"
              x={cropRect.x}
              y={cropRect.y}
              width={cropRect.w}
              height={cropRect.h}
              fill="none"
              stroke="#2563eb"
              strokeWidth={1}
              strokeDasharray="6 4"
              opacity={0.9}
              pointerEvents="none"
            />
            {/* 크롭 중심 십자 — 다운로드 시 제거 */}
            <g
              data-editor-only="true"
              pointerEvents="none"
              strokeLinecap="round"
            >
              <line
                x1={cropCx - crossArm}
                y1={cropCy}
                x2={cropCx + crossArm}
                y2={cropCy}
                stroke="#ffffff"
                strokeWidth={3}
                opacity={0.95}
              />
              <line
                x1={cropCx}
                y1={cropCy - crossArm}
                x2={cropCx}
                y2={cropCy + crossArm}
                stroke="#ffffff"
                strokeWidth={3}
                opacity={0.95}
              />
              <line
                x1={cropCx - crossArm}
                y1={cropCy}
                x2={cropCx + crossArm}
                y2={cropCy}
                stroke="#1f2937"
                strokeWidth={1}
                opacity={0.9}
              />
              <line
                x1={cropCx}
                y1={cropCy - crossArm}
                x2={cropCx}
                y2={cropCy + crossArm}
                stroke="#1f2937"
                strokeWidth={1}
                opacity={0.9}
              />
            </g>
          </svg>
        </div>

        {/* 색상 */}
        <div className="mb-4">
          <label className="mb-2 block font-medium">색상</label>
          <div className="flex flex-wrap items-center gap-4">
            <input
              type="color"
              value={style.color}
              onChange={(e) => handleColorChange(e.target.value)}
              className="h-10 w-14 cursor-pointer rounded border"
            />
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 w-12">코드</span>
                <input
                  type="text"
                  value={style.color}
                  onChange={(e) => handleColorChange(e.target.value)}
                  className="w-24 rounded border px-2 py-1 font-mono text-sm"
                  placeholder="#000000"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 w-12">RGB</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb.r}
                  onChange={(e) =>
                    handleRgbChange(
                      parseInt(e.target.value) || 0,
                      rgb.g,
                      rgb.b
                    )
                  }
                  className="w-14 rounded border px-1 py-0.5"
                />
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb.g}
                  onChange={(e) =>
                    handleRgbChange(
                      rgb.r,
                      parseInt(e.target.value) || 0,
                      rgb.b
                    )
                  }
                  className="w-14 rounded border px-1 py-0.5"
                />
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb.b}
                  onChange={(e) =>
                    handleRgbChange(
                      rgb.r,
                      rgb.g,
                      parseInt(e.target.value) || 0
                    )
                  }
                  className="w-14 rounded border px-1 py-0.5"
                />
                <span className="text-xs text-gray-500 font-mono">
                  ({rgb.r}, {rgb.g}, {rgb.b})
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 효과 - 이미지 분석 기반 */}
        <div className="mb-6 space-y-3">
          <label className="block font-medium">효과</label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={style.effectLighting ?? false}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, effectLighting: e.target.checked }))
                }
              />
              <span>광원 (좌상단)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={style.effect3d}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, effect3d: e.target.checked }))
                }
              />
              <span>입체 (베벨)</span>
            </label>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={style.effectRoundCorner ?? false}
                  onChange={(e) =>
                    setStyle((s) => ({ ...s, effectRoundCorner: e.target.checked }))
                  }
                />
                <span>모서리 라운드</span>
              </label>
              {style.effectRoundCorner && (
                <div className="ml-6 flex items-center gap-2">
                  <input
                    type="range"
                    min={1}
                    max={cornerRoundCap}
                    value={Math.min(cornerRoundCap, Math.max(1, style.cornerRoundAmount ?? 2))}
                    onChange={(e) =>
                      setStyle((s) => ({
                        ...s,
                        cornerRoundAmount: Number(e.target.value),
                      }))
                    }
                    className="flex-1 max-w-32"
                  />
                  <input
                    type="number"
                    min={1}
                    max={cornerRoundCap}
                    value={Math.min(cornerRoundCap, Math.max(1, style.cornerRoundAmount ?? 2))}
                    onChange={(e) =>
                      setStyle((s) => ({
                        ...s,
                        cornerRoundAmount: Math.min(
                          cornerRoundCap,
                          Math.max(1, Number(e.target.value))
                        ),
                      }))
                    }
                    className="w-12 rounded border px-1 py-0.5 text-right text-sm"
                  />
                  <span className="text-xs text-gray-500">(1~{cornerRoundCap})</span>
                </div>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={style.effectDropShadow ?? false}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, effectDropShadow: e.target.checked }))
                }
              />
              <span>드롭 쉐도우</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={style.effectGlow}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, effectGlow: e.target.checked }))
                }
              />
              <span>광원 글로우</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={style.effectStep}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, effectStep: e.target.checked }))
                }
              />
              <span>계단 효과</span>
            </label>
          </div>

          {/* 마진 / 패딩 */}
          <div className="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-700">
            <label className="block font-medium">마진 / 패딩</label>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm text-gray-600">마진 (바깥쪽, px)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={style.margin ?? 0}
                    onChange={(e) =>
                      setStyle((s) => ({ ...s, margin: Number(e.target.value) }))
                    }
                    className="flex-1"
                  />
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={style.margin ?? 0}
                    onChange={(e) =>
                      setStyle((s) => ({
                        ...s,
                        margin: Math.min(24, Math.max(0, Number(e.target.value))),
                      }))
                    }
                    className="w-14 rounded border px-1 py-0.5 text-right"
                  />
                </div>
                {(style.margin ?? 0) > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={style.marginColor ?? "#e8e8e8"}
                        onChange={(e) =>
                          setStyle((s) => ({ ...s, marginColor: e.target.value }))
                        }
                        className="h-8 w-10 cursor-pointer rounded border"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500 w-10">코드</span>
                          <input
                            type="text"
                            value={style.marginColor ?? "#e8e8e8"}
                            onChange={(e) =>
                              setStyle((s) => ({ ...s, marginColor: e.target.value }))
                            }
                            className="w-20 rounded border px-1.5 py-0.5 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-500 w-10">RGB</span>
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={rgbMargin.r}
                            onChange={(e) =>
                              handleMarginColorRgb(
                                parseInt(e.target.value) || 0,
                                rgbMargin.g,
                                rgbMargin.b
                              )
                            }
                            className="w-10 rounded border px-1 py-0.5 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={rgbMargin.g}
                            onChange={(e) =>
                              handleMarginColorRgb(
                                rgbMargin.r,
                                parseInt(e.target.value) || 0,
                                rgbMargin.b
                              )
                            }
                            className="w-10 rounded border px-1 py-0.5 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={rgbMargin.b}
                            onChange={(e) =>
                              handleMarginColorRgb(
                                rgbMargin.r,
                                rgbMargin.g,
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-10 rounded border px-1 py-0.5 text-xs"
                          />
                          <span className="text-xs text-gray-500 font-mono">
                            ({rgbMargin.r},{rgbMargin.g},{rgbMargin.b})
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="text-xs text-gray-500 w-10">투명도</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={style.marginOpacity ?? 1}
                        onChange={(e) =>
                          setStyle((s) => ({
                            ...s,
                            marginOpacity: Math.min(1, Math.max(0, Number(e.target.value))),
                          }))
                        }
                        className="flex-1"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.01}
                        value={style.marginOpacity ?? 1}
                        onChange={(e) =>
                          setStyle((s) => ({
                            ...s,
                            marginOpacity: Math.min(
                              1,
                              Math.max(0, Number(e.target.value))
                            ),
                          }))
                        }
                        className="w-16 rounded border px-1 py-0.5 text-right text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm text-gray-600">패딩 (안쪽, px)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={style.padding ?? 0}
                    onChange={(e) =>
                      setStyle((s) => ({ ...s, padding: Number(e.target.value) }))
                    }
                    className="flex-1"
                  />
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={style.padding ?? 0}
                    onChange={(e) =>
                      setStyle((s) => ({
                        ...s,
                        padding: Math.min(24, Math.max(0, Number(e.target.value))),
                      }))
                    }
                    className="w-14 rounded border px-1 py-0.5 text-right"
                  />
                </div>
                {(style.padding ?? 0) > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={style.paddingColor ?? "#e0e0e0"}
                        onChange={(e) =>
                          setStyle((s) => ({ ...s, paddingColor: e.target.value }))
                        }
                        className="h-8 w-10 cursor-pointer rounded border"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500 w-10">코드</span>
                          <input
                            type="text"
                            value={style.paddingColor ?? "#e0e0e0"}
                            onChange={(e) =>
                              setStyle((s) => ({ ...s, paddingColor: e.target.value }))
                            }
                            className="w-20 rounded border px-1.5 py-0.5 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-500 w-10">RGB</span>
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={rgbPadding.r}
                            onChange={(e) =>
                              handlePaddingColorRgb(
                                parseInt(e.target.value) || 0,
                                rgbPadding.g,
                                rgbPadding.b
                              )
                            }
                            className="w-10 rounded border px-1 py-0.5 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={rgbPadding.g}
                            onChange={(e) =>
                              handlePaddingColorRgb(
                                rgbPadding.r,
                                parseInt(e.target.value) || 0,
                                rgbPadding.b
                              )
                            }
                            className="w-10 rounded border px-1 py-0.5 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={rgbPadding.b}
                            onChange={(e) =>
                              handlePaddingColorRgb(
                                rgbPadding.r,
                                rgbPadding.g,
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-10 rounded border px-1 py-0.5 text-xs"
                          />
                          <span className="text-xs text-gray-500 font-mono">
                            ({rgbPadding.r},{rgbPadding.g},{rgbPadding.b})
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm text-gray-600">나무 질감</label>
            <select
              value={style.woodTexture}
              onChange={(e) =>
                setStyle((s) => ({
                  ...s,
                  woodTexture: e.target.value as WoodTextureType,
                }))
              }
              className="rounded border px-3 py-2"
            >
              <option value="none">없음</option>
              <option value="oak">오크 (Oak)</option>
              <option value="walnut">월넛 (Walnut)</option>
              <option value="pine">소나무 (Pine)</option>
              <option value="birch">자작나무 (Birch)</option>
              <option value="cherry">체리 (Cherry)</option>
              <option value="mahogany">마호가니 (Mahogany)</option>
            </select>
          </div>
        </div>

        {/* 버튼 */}
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => onSave(style)}
            className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
          >
            적용
          </button>
          <button
            onClick={handleDownload}
            className="rounded bg-green-600 px-4 py-2 text-white hover:bg-green-700"
          >
            PNG 다운로드
          </button>
          <button
            onClick={() => setStyle(DEFAULT_BLOCK_STYLE)}
            className="rounded border px-4 py-2 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            초기화
          </button>
          <button
            onClick={onClose}
            className="rounded border px-4 py-2 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            취소
          </button>
        </div>
      </div>
    </div>
  );
}

function parseRgb(hex: string): { r: number; g: number; b: number } {
  const m = hex.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (m) {
    return {
      r: parseInt(m[1], 16),
      g: parseInt(m[2], 16),
      b: parseInt(m[3], 16),
    };
  }
  return { r: 0, g: 0, b: 0 };
}
