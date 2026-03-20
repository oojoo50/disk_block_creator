"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DiskCanvas, type DiskBackground } from "@/components/DiskCanvas";
import { BlockEditor } from "@/components/BlockEditor";
import type { BlockId, BlockStyle } from "@/types/disk";
import { DEFAULT_BLOCK_STYLE } from "@/types/disk";
import {
  loadBlockStylesFromLocalStorage,
  saveBlockStylesToLocalStorage,
} from "@/utils/blockStylesStorage";

const MAX_R = 380;
const MIN_START_PERCENT = 5;
const MAX_START_PERCENT = 95;

function blockKey(ringIndex: number, sectorIndex: number): string {
  return `${ringIndex}-${sectorIndex}`;
}

export default function HomePage() {
  const [startRadiusPercent, setStartRadiusPercent] = useState(20);
  const startRadius = (MAX_R * startRadiusPercent) / 100;
  const [ringCount, setRingCount] = useState(8);
  const [sectorCount, setSectorCount] = useState(24);
  const [blockStyles, setBlockStyles] = useState<Map<string, BlockStyle>>(new Map());
  const [editingBlock, setEditingBlock] = useState<BlockId | null>(null);
  const [background, setBackground] = useState<DiskBackground>({
    type: "color",
    color: "#f5f5f5",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBlockStyles(loadBlockStylesFromLocalStorage());
  }, []);

  const handleBlockClick = useCallback((id: BlockId) => {
    setEditingBlock(id);
  }, []);

  const handleSaveBlock = useCallback((id: BlockId, style: BlockStyle) => {
    setBlockStyles((prev) => {
      const next = new Map(prev);
      next.set(blockKey(id.ringIndex, id.sectorIndex), style);
      saveBlockStylesToLocalStorage(next);
      return next;
    });
    setEditingBlock(null);
  }, []);

  const getBlockStyle = useCallback(
    (id: BlockId): BlockStyle => {
      return blockStyles.get(blockKey(id.ringIndex, id.sectorIndex)) ?? { ...DEFAULT_BLOCK_STYLE };
    },
    [blockStyles]
  );

  return (
    <main className="min-h-screen bg-gray-100 p-6 dark:bg-gray-950">
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 text-3xl font-bold text-gray-900 dark:text-white">
          원판 블록 디자이너
        </h1>

        {/* 설정 패널 */}
        <div className="mb-6 rounded-xl bg-white p-6 shadow-md dark:bg-gray-900">
          <h2 className="mb-4 text-lg font-semibold">설정</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                1. 시작원 반지름 (중심)
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={MIN_START_PERCENT}
                  max={MAX_START_PERCENT}
                  value={startRadiusPercent}
                  onChange={(e) => setStartRadiusPercent(Number(e.target.value))}
                  className="flex-1"
                />
                <input
                  type="number"
                  min={MIN_START_PERCENT}
                  max={MAX_START_PERCENT}
                  value={startRadiusPercent}
                  onChange={(e) =>
                    setStartRadiusPercent(
                      Math.min(MAX_START_PERCENT, Math.max(MIN_START_PERCENT, Number(e.target.value)))
                    )
                  }
                  className="w-20 rounded border px-2 py-1 text-right"
                />
                <span className="text-sm text-gray-500">%</span>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                2. 링 개수
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={ringCount}
                onChange={(e) =>
                  setRingCount(Math.min(30, Math.max(1, Number(e.target.value))))
                }
                className="w-full rounded border px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                3. 섹터 개수
              </label>
              <input
                type="number"
                min={4}
                max={72}
                value={sectorCount}
                onChange={(e) =>
                  setSectorCount(Math.min(72, Math.max(4, Number(e.target.value))))
                }
                className="w-full rounded border px-3 py-2"
              />
              <p className="mt-1 text-xs text-gray-500">
                각도: {360 / sectorCount}° per 섹터
              </p>
            </div>
          </div>

          {/* 배경 설정 */}
          <div className="mt-6 border-t border-gray-200 pt-6 dark:border-gray-700">
            <h3 className="mb-3 font-medium text-gray-700 dark:text-gray-300">원판 배경</h3>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  id="bg-color"
                  name="bg-type"
                  checked={background.type === "color"}
                  onChange={() => {
                    if (background.imageUrl) URL.revokeObjectURL(background.imageUrl);
                    setBackground({ type: "color", color: background.color ?? "#f5f5f5" });
                  }}
                />
                <label htmlFor="bg-color" className="cursor-pointer">색상</label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  id="bg-image"
                  name="bg-type"
                  checked={background.type === "image"}
                  onChange={() =>
                    setBackground({ type: "image", imageUrl: background.imageUrl ?? undefined })
                  }
                />
                <label htmlFor="bg-image" className="cursor-pointer">이미지</label>
              </div>
              {background.type === "color" && (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={background.color ?? "#f5f5f5"}
                    onChange={(e) =>
                      setBackground({ ...background, color: e.target.value })
                    }
                    className="h-8 w-12 cursor-pointer rounded border"
                  />
                  <input
                    type="text"
                    value={background.color ?? "#f5f5f5"}
                    onChange={(e) =>
                      setBackground({ ...background, color: e.target.value })
                    }
                    className="w-24 rounded border px-2 py-1 font-mono text-sm"
                  />
                </div>
              )}
              {background.type === "image" && (
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const url = URL.createObjectURL(file);
                        setBackground({ ...background, imageUrl: url });
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded border px-3 py-1.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-800"
                  >
                    이미지 선택
                  </button>
                  {background.imageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (background.imageUrl) URL.revokeObjectURL(background.imageUrl);
                        setBackground({ ...background, imageUrl: undefined });
                      }}
                      className="text-sm text-red-600 hover:underline"
                    >
                      제거
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 원판 캔버스 */}
        <div className="mb-6 flex justify-center">
          <DiskCanvas
            startRadius={startRadius}
            ringCount={ringCount}
            sectorCount={sectorCount}
            blockStyles={blockStyles}
            background={background}
            onBlockClick={handleBlockClick}
          />
        </div>

        <p className="mb-4 text-center text-sm text-gray-600 dark:text-gray-400">
          블록을 클릭하여 편집하고, PNG로 다운로드하세요.
          <span className="mt-1 block text-xs text-gray-500 dark:text-gray-500">
            블록 편집 후 「적용」하면 스타일이 이 브라우저 로컬 저장소에 저장되고, 다음에 페이지를 열면 자동으로 불러옵니다.
          </span>
        </p>
      </div>

      {/* 블록 편집 모달 */}
      {editingBlock && (
        <BlockEditor
          blockId={editingBlock}
          blockStyle={getBlockStyle(editingBlock)}
          startRadius={startRadius}
          ringCount={ringCount}
          sectorCount={sectorCount}
          maxR={MAX_R}
          onSave={(style) => handleSaveBlock(editingBlock, style)}
          onClose={() => setEditingBlock(null)}
        />
      )}
    </main>
  );
}
