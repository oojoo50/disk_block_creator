/** SSR/클라이언트 hydration 일치: 부동소수점 문자열을 고정 소수점으로 포맷 */
const PRECISION = 6;
function fmt(n: number): string {
  return n.toFixed(PRECISION);
}

/**
 * SVG 좌표계: x는 오른쪽, y는 아래
 * 수학적 각도: 0° = 오른쪽(x+), 90° = 위(y-)
 * SVG에서 위쪽 = -y 이므로: x = r*cos(θ), y = -r*sin(θ)
 */
export function polarToSvg(r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: r * Math.cos(rad),
    y: -r * Math.sin(rad),
  };
}

/**
 * 링 인덱스 ringIndex와 섹터 인덱스 sectorIndex에 해당하는
 * annulus sector(환형 부채꼴) SVG path 생성
 *
 * SSR hydration 일치를 위해 좌표를 고정 소수점으로 포맷합니다.
 *
 * @param innerR - 안쪽 반지름
 * @param outerR - 바깥쪽 반지름
 * @param startAngle - 시작 각도 (도)
 * @param endAngle - 끝 각도 (도)
 */
export function sectorPath(
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  const p1 = polarToSvg(innerR, startAngle);
  const p2 = polarToSvg(outerR, startAngle);
  const p3 = polarToSvg(outerR, endAngle);
  const p4 = polarToSvg(innerR, endAngle);

  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${fmt(p1.x)} ${fmt(p1.y)}`,
    `L ${fmt(p2.x)} ${fmt(p2.y)}`,
    `A ${fmt(outerR)} ${fmt(outerR)} 0 ${largeArc} 0 ${fmt(p3.x)} ${fmt(p3.y)}`,
    `L ${fmt(p4.x)} ${fmt(p4.y)}`,
    `A ${fmt(innerR)} ${fmt(innerR)} 0 ${largeArc} 1 ${fmt(p1.x)} ${fmt(p1.y)}`,
    "Z",
  ].join(" ");
}

/** 각도가 [start, end] 구간(끝 포함)에 있는지 확인 (0~360 래핑) */
function angleInRange(angle: number, start: number, end: number): boolean {
  const a = ((angle % 360) + 360) % 360;
  const s = ((start % 360) + 360) % 360;
  const e = ((end % 360) + 360) % 360;
  if (s <= e) return a >= s && a <= e;
  return a >= s || a <= e;
}

/**
 * annulus sector의 바운딩 박스 계산
 */
export function sectorBBox(
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): { x: number; y: number; width: number; height: number } {
  const corners = [
    polarToSvg(innerR, startAngle),
    polarToSvg(outerR, startAngle),
    polarToSvg(outerR, endAngle),
    polarToSvg(innerR, endAngle),
  ];
  const checkAngles = [0, 90, 180, 270];
  let minX = corners[0].x;
  let maxX = corners[0].x;
  let minY = corners[0].y;
  let maxY = corners[0].y;

  for (const p of corners) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  for (const a of checkAngles) {
    if (angleInRange(a, startAngle, endAngle)) {
      for (const r of [innerR, outerR]) {
        const p = polarToSvg(r, a);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
