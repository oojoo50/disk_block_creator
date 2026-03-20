"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  cornerRoundMaxForSector,
  diskFaceAlignmentRotationDeg,
  roundedSectorPath,
  sectorBBox,
  sectorPath,
} from "@/utils/geometry";
import type { BlockId, BlockStyle, WoodTextureType } from "@/types/disk";
import { BlockRenderer } from "./BlockRenderer";
import { DEFAULT_BLOCK_STYLE } from "@/types/disk";

const PREVIEW_PAD = 8;
const PREVIEW_MAX = 320;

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

  const previewBox = useMemo(() => {
    const bbox = sectorBBox(innerR, outerR, startAngle, endAngle);
    let pad = PREVIEW_PAD;
    // 면 기준 회전(-sectorAngle/2) 시 축 정렬 bbox가 살짝 부족할 수 있어 여유
    pad += Math.ceil(outerR * Math.sin((sectorAngle / 2) * (Math.PI / 180)));
    if (style.effectGlow) pad += 6;
    if (style.effectDropShadow) pad += 8;
    if ((style.margin ?? 0) > 0) pad += style.margin! + 2;
    const x = bbox.x - pad;
    const y = bbox.y - pad;
    const w = bbox.width + pad * 2;
    const h = bbox.height + pad * 2;
    const scale = PREVIEW_MAX / Math.max(w, h, 1);
    return { x, y, w, h, scale };
  }, [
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

    let pad = 2;
    if (style.effectGlow) pad += 6;
    if (style.effectDropShadow) pad += 10;
    if ((style.margin ?? 0) > 0) pad += style.margin! + 4;
    const x = bbox.x - pad;
    const y = bbox.y - pad;
    const w = bbox.width + pad * 2;
    const h = bbox.height + pad * 2;

    const clone = svgEl.cloneNode(true) as SVGElement;
    clone.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    const scaledG = clone.querySelector('g[transform*="scale"]');
    if (scaledG) scaledG.removeAttribute("transform");
    const scale = Math.max(1, 512 / Math.max(w, h));
    const outW = Math.ceil(w * scale);
    const outH = Math.ceil(h * scale);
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
  }, [blockId, pathD, style.effectGlow, style.effectDropShadow, style.margin]);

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
          className="mb-6 flex justify-center rounded-lg bg-[linear-gradient(45deg,#808080_25%,transparent_25%),linear-gradient(-45deg,#808080_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#808080_75%),linear-gradient(-45deg,transparent_75%,#808080_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0px] bg-[#c0c0c0] p-4"
        >
          <svg
            width={previewBox.w * previewBox.scale}
            height={previewBox.h * previewBox.scale}
            viewBox={`${previewBox.x} ${previewBox.y} ${previewBox.w} ${previewBox.h}`}
          >
            <defs>
              <BlockRenderer.Definitions />
            </defs>
            <g transform={`rotate(${diskFaceAlignmentRotationDeg(sectorAngle)})`}>
              <BlockRenderer pathD={pathD} style={style} />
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
