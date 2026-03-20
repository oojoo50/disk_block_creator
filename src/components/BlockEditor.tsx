"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  computeTightCropViewBox,
  cornerRoundMaxForSector,
  diskFaceAlignmentRotationDeg,
  roundedSectorPath,
  sectorBBox,
  sectorPath,
  type TightCropRect,
} from "@/utils/geometry";
import type { BlockId, BlockStyle, WoodTextureType } from "@/types/disk";
import { BlockRenderer } from "./BlockRenderer";
import { DEFAULT_BLOCK_STYLE } from "@/types/disk";
import {
  BLOCK_PREVIEW_PAN_STORAGE_KEY,
  PREVIEW_PAN_X_MAX,
  PREVIEW_PAN_X_MIN,
  PREVIEW_PAN_Y_MAX,
  PREVIEW_PAN_Y_MIN,
  loadPanForBlock,
  savePanForBlock,
} from "@/utils/blockPreviewPanStorage";

/**
 * 회전·필터가 적용된 블록 `<g>`의 getBBox(부모 SVG 좌표) + 동일 패딩 → 크롭 rect.
 * 브라우저는 보통 필터 번짐을 bbox에 넣지 않으므로 `computeExportExtraRadius` 패딩을 유지합니다.
 */
function cropFromRenderedBlockGroup(g: SVGGElement, pad: number): TightCropRect | null {
  try {
    const bb = g.getBBox();
    if (!(bb.width > 0 && bb.height > 0)) return null;
    const p = Math.max(0, pad);
    return {
      x: bb.x - p,
      y: bb.y - p,
      w: bb.width + 2 * p,
      h: bb.height + 2 * p,
    };
  } catch {
    return null;
  }
}

/**
 * 편집기 미리보기용 viewBox: `tight` 크롭(그림자·마진 포함)을 빠짐없이 담으면서,
 * 본체 기하 중심 (pcx, pcy)을 사각형의 정중앙에 둡니다.
 * (그룹 bbox 중심 ≠ 본체 path 중심일 때 블록이 화면 왼쪽으로 치우치는 현상을 줄입니다.)
 */
function previewViewBoxAroundPrimary(
  tight: TightCropRect,
  pcx: number,
  pcy: number
): TightCropRect {
  const halfW = Math.max(
    tight.w / 2,
    Math.abs(pcx - tight.x),
    Math.abs(pcx - (tight.x + tight.w))
  );
  const halfH = Math.max(
    tight.h / 2,
    Math.abs(pcy - tight.y),
    Math.abs(pcy - (tight.y + tight.h))
  );
  return {
    x: pcx - halfW,
    y: pcy - halfH,
    w: 2 * halfW,
    h: 2 * halfH,
  };
}

/**
 * 본체 path의 **화면상** 중심을 SVG 루트 user space(viewBox와 동일)로 변환합니다.
 * `getBBox()`는 회전/이동 전 로컬 좌표를 주는 경우가 있어 crop·viewBox와 어긋납니다.
 */
function primaryVisualCenterInSvgUserSpace(
  svg: SVGSVGElement,
  primary: SVGGraphicsElement
): { x: number; y: number } | null {
  try {
    const rect = primary.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    const cxPx = rect.left + rect.width / 2;
    const cyPx = rect.top + rect.height / 2;
    const pt = svg.createSVGPoint();
    pt.x = cxPx;
    pt.y = cyPx;
    const inv = svg.getScreenCTM()?.inverse();
    if (!inv) return null;
    const out = pt.matrixTransform(inv);
    if (!Number.isFinite(out.x) || !Number.isFinite(out.y)) return null;
    return { x: out.x, y: out.y };
  } catch {
    return null;
  }
}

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

  const blockWorldRef = useRef<SVGGElement | null>(null);
  const [cropRect, setCropRect] = useState<TightCropRect>(() => {
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    return computeTightCropViewBox(
      sectorBBox(innerR, outerR, startAngle, endAngle),
      rot,
      computeExportExtraRadius(style)
    );
  });
  /** 미리보기 SVG viewBox — 본체 중심이 화면 중앙에 오도록 tight 크롭보다 넓을 수 있음 */
  const [previewViewBox, setPreviewViewBox] = useState<TightCropRect>(() => {
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    return computeTightCropViewBox(
      sectorBBox(innerR, outerR, startAngle, endAngle),
      rot,
      computeExportExtraRadius(style)
    );
  });
  /** 십자: 본체 path(`data-block-bounds-primary`) getBBox 중심 — SVG user space = viewBox 좌표 */
  const [crossCenter, setCrossCenter] = useState(() => {
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    const c = computeTightCropViewBox(
      sectorBBox(innerR, outerR, startAngle, endAngle),
      rot,
      computeExportExtraRadius(style)
    );
    return { cx: c.x + c.w / 2, cy: c.y + c.h / 2 };
  });

  /** 미리보기만: 블록 이동 (로컬 저장소). 초기값은 즉시 복원해 첫 페인트부터 맞춤 */
  const [previewPanX, setPreviewPanX] = useState(() => loadPanForBlock(blockId).x);
  const [previewPanY, setPreviewPanY] = useState(() => loadPanForBlock(blockId).y);

  useLayoutEffect(() => {
    const p = loadPanForBlock(blockId);
    setPreviewPanX(p.x);
    setPreviewPanY(p.y);
  }, [blockId.ringIndex, blockId.sectorIndex]);

  /** 슬라이더/숫자/초기화에서만 저장 — useEffect 자동 저장은 (0,0) 덮어쓰기·blockId 경합을 일으킬 수 있음 */
  const clampPanX = useCallback((x: number) => {
    return Math.min(PREVIEW_PAN_X_MAX, Math.max(PREVIEW_PAN_X_MIN, Math.round(x)));
  }, []);
  const clampPanY = useCallback((y: number) => {
    return Math.min(PREVIEW_PAN_Y_MAX, Math.max(PREVIEW_PAN_Y_MIN, Math.round(y)));
  }, []);

  const persistPreviewPan = useCallback(
    (x: number, y: number) => {
      savePanForBlock(blockId, { x: clampPanX(x), y: clampPanY(y) });
    },
    [blockId, clampPanX, clampPanY]
  );

  useLayoutEffect(() => {
    const g = blockWorldRef.current;
    const pad = computeExportExtraRadius(style);
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);
    const fallbackCrop = computeTightCropViewBox(
      sectorBBox(innerR, outerR, startAngle, endAngle),
      rot,
      pad
    );

    const crop = g ? cropFromRenderedBlockGroup(g, pad) ?? fallbackCrop : fallbackCrop;
    setCropRect(crop);

    /* 본체 중심: getBBox()는 회전 그룹 안 path에 대해 루트 좌표와 불일치할 수 있음 → 화면 bbox → viewBox 좌표 */
    let cx = crop.x + crop.w / 2;
    let cy = crop.y + crop.h / 2;
    const svg = previewRef.current?.querySelector("svg") as SVGSVGElement | null;
    if (g && svg) {
      const primary = g.querySelector(
        "[data-block-bounds-primary]"
      ) as SVGGraphicsElement | null;
      if (primary) {
        const vis = primaryVisualCenterInSvgUserSpace(svg, primary);
        if (vis) {
          cx = vis.x;
          cy = vis.y;
        } else {
          try {
            const pb = primary.getBBox();
            if (pb.width > 0 && pb.height > 0) {
              cx = pb.x + pb.width / 2;
              cy = pb.y + pb.height / 2;
            }
          } catch {
            /* ignore */
          }
        }
      }
    }

    const vb = previewViewBoxAroundPrimary(crop, cx, cy);
    setPreviewViewBox(vb);
    /* 십자 = viewBox 기하 중심 (= 본체 기준으로 맞춘 미리보기의 화면 중앙과 일치) */
    setCrossCenter({ cx: vb.x + vb.w / 2, cy: vb.y + vb.h / 2 });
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
    style.padding,
    style.effectRoundCorner,
    style.cornerRoundAmount,
    previewPanX,
    previewPanY,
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

    const extra = computeExportExtraRadius(style);
    const rot = diskFaceAlignmentRotationDeg(sectorAngle);

    const g = previewRef.current.querySelector(
      "[data-block-render-root]"
    ) as SVGGElement | null;
    const fromDom = g ? cropFromRenderedBlockGroup(g, extra) : null;
    let x: number;
    let y: number;
    let w: number;
    let h: number;
    if (fromDom && fromDom.w > 0 && fromDom.h > 0) {
      x = fromDom.x;
      y = fromDom.y;
      w = fromDom.w;
      h = fromDom.h;
    } else {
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
      const fb = computeTightCropViewBox(
        { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
        rot,
        extra
      );
      x = fb.x;
      y = fb.y;
      w = fb.w;
      h = fb.h;
    }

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
    style.padding,
    style.effectRoundCorner,
    style.cornerRoundAmount,
  ]);

  const crossArm = Math.max(8, Math.min(previewViewBox.w, previewViewBox.h) * 0.05);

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
            style={{ aspectRatio: `${previewViewBox.w} / ${previewViewBox.h}` }}
            viewBox={`${previewViewBox.x} ${previewViewBox.y} ${previewViewBox.w} ${previewViewBox.h}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <BlockRenderer.Definitions />
            </defs>
            <g
              ref={blockWorldRef}
              data-block-render-root
              transform={`translate(${previewPanX} ${previewPanY})`}
            >
              <g transform={`rotate(${diskFaceAlignmentRotationDeg(sectorAngle)})`}>
                <BlockRenderer pathD={pathD} style={style} />
              </g>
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
                x1={crossCenter.cx - crossArm}
                y1={crossCenter.cy}
                x2={crossCenter.cx + crossArm}
                y2={crossCenter.cy}
                stroke="#ffffff"
                strokeWidth={3}
                opacity={0.95}
              />
              <line
                x1={crossCenter.cx}
                y1={crossCenter.cy - crossArm}
                x2={crossCenter.cx}
                y2={crossCenter.cy + crossArm}
                stroke="#ffffff"
                strokeWidth={3}
                opacity={0.95}
              />
              <line
                x1={crossCenter.cx - crossArm}
                y1={crossCenter.cy}
                x2={crossCenter.cx + crossArm}
                y2={crossCenter.cy}
                stroke="#1f2937"
                strokeWidth={1}
                opacity={0.9}
              />
              <line
                x1={crossCenter.cx}
                y1={crossCenter.cy - crossArm}
                x2={crossCenter.cx}
                y2={crossCenter.cy + crossArm}
                stroke="#1f2937"
                strokeWidth={1}
                opacity={0.9}
              />
            </g>
          </svg>
        </div>

        {/* 미리보기 위치 이동 (세션 전용, 스타일 저장 제외) */}
        <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 dark:border-gray-700 dark:bg-gray-800/50">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label className="block text-sm font-medium text-gray-800 dark:text-gray-100">
              미리보기 위치 이동
            </label>
            <button
              type="button"
              onClick={() => {
                setPreviewPanX(0);
                setPreviewPanY(0);
                savePanForBlock(blockId, { x: 0, y: 0 });
              }}
              className="rounded border border-gray-300 bg-white px-2 py-1 text-xs hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-900 dark:hover:bg-gray-800"
            >
              위치 초기화
            </button>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="w-16 shrink-0 text-xs text-gray-600 dark:text-gray-300">좌우</span>
            <span className="select-none text-xs text-gray-500" title="왼쪽">
              ←
            </span>
            <input
              type="range"
              min={PREVIEW_PAN_X_MIN}
              max={PREVIEW_PAN_X_MAX}
              step={1}
              value={previewPanX}
              onChange={(e) => {
                const nx = Number(e.target.value);
                setPreviewPanX(nx);
                persistPreviewPan(nx, previewPanY);
              }}
              className="h-2 min-w-[120px] flex-1 cursor-pointer accent-blue-600"
              aria-label="미리보기 블록 좌우 위치"
            />
            <span className="select-none text-xs text-gray-500" title="오른쪽">
              →
            </span>
            <input
              type="number"
              min={PREVIEW_PAN_X_MIN}
              max={PREVIEW_PAN_X_MAX}
              step={1}
              value={previewPanX}
              onChange={(e) => {
                const nx = clampPanX(Number(e.target.value) || 0);
                setPreviewPanX(nx);
                persistPreviewPan(nx, previewPanY);
              }}
              className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-right text-sm tabular-nums dark:border-gray-600 dark:bg-gray-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="w-16 shrink-0 text-xs text-gray-600 dark:text-gray-300">상하</span>
            <span className="select-none text-xs text-gray-500" title="위 (SVG -Y)">
              ↑
            </span>
            <input
              type="range"
              min={PREVIEW_PAN_Y_MIN}
              max={PREVIEW_PAN_Y_MAX}
              step={1}
              value={previewPanY}
              onChange={(e) => {
                const ny = Number(e.target.value);
                setPreviewPanY(ny);
                persistPreviewPan(previewPanX, ny);
              }}
              className="h-2 min-w-[120px] flex-1 cursor-pointer accent-blue-600"
              aria-label="미리보기 블록 상하 위치"
            />
            <span className="select-none text-xs text-gray-500" title="아래 (SVG +Y)">
              ↓
            </span>
            <input
              type="number"
              min={PREVIEW_PAN_Y_MIN}
              max={PREVIEW_PAN_Y_MAX}
              step={1}
              value={previewPanY}
              onChange={(e) => {
                const ny = clampPanY(Number(e.target.value) || 0);
                setPreviewPanY(ny);
                persistPreviewPan(previewPanX, ny);
              }}
              className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-right text-sm tabular-nums dark:border-gray-600 dark:bg-gray-900"
            />
            <span className="text-xs text-gray-500">px (SVG)</span>
          </div>

          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            좌우: 음수 왼쪽 · 양수 오른쪽. 상하: 음수 위 · 양수 아래(SVG 좌표). 블록 스타일 「적용」과는 별도로, 링·섹터별 위치는 이 브라우저 로컬 저장소(
            <code className="rounded bg-gray-200 px-0.5 dark:bg-gray-700">{BLOCK_PREVIEW_PAN_STORAGE_KEY}</code>
            )에 저장됩니다(슬라이더·숫자 입력·위치 초기화 시). PNG 다운로드에는 이동 값이 반영됩니다.
          </p>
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
