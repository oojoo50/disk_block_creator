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
 * 원판을 "선 기준"(방사선이 각도 0, θ, 2θ…)이 아니라
 * "면 기준"(각 섹터의 중앙이 동·서·남·북 0°, 90°, …에 오도록)으로 보이게 할 때
 * 블록·눈금 전체에 걸 회전각(도). SVG `transform="rotate(...)"` — 원점은 원판 중심.
 *
 * 수학 각도: 0° = 오른쪽(동), 90° = 위(북) — `polarToSvg`와 동일.
 */
export function diskFaceAlignmentRotationDeg(sectorAngleDeg: number): number {
  return -sectorAngleDeg / 2;
}

/**
 * SVG `transform="rotate(deg)"` (원점 기준, deg는 도)와 동일하게 점을 회전합니다.
 * SVG 2 / CSS: x' = cos(θ)x + sin(θ)y, y' = -sin(θ)x + cos(θ)y
 */
export function svgRotatePointDeg(
  x: number,
  y: number,
  rotationDeg: number
): { x: number; y: number } {
  const r = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return {
    x: x * c + y * s,
    y: -x * s + y * c,
  };
}

export type SvgBBox = { x: number; y: number; width: number; height: number };

export type TightCropRect = { x: number; y: number; w: number; h: number };

/**
 * 블록 path의 축정렬 bbox(로컬 좌표)를 `rotationDeg`만큼 회전한 뒤,
 * 회전된 도형을 감싸는 **최소 축정렬 사각형** viewBox를 구합니다.
 * `pad`: 글로우/그림자/마진 등 필터로 튀어나올 수 있는 여유(사방 동일 패딩).
 */
export function computeTightCropViewBox(
  bbox: SvgBBox,
  rotationDeg: number,
  pad: number
): TightCropRect {
  const xmin = bbox.x;
  const ymin = bbox.y;
  const xmax = bbox.x + bbox.width;
  const ymax = bbox.y + bbox.height;
  const corners: [number, number][] = [
    [xmin, ymin],
    [xmax, ymin],
    [xmin, ymax],
    [xmax, ymax],
  ];
  let minXp = Infinity;
  let maxXp = -Infinity;
  let minYp = Infinity;
  let maxYp = -Infinity;
  for (const [cx, cy] of corners) {
    const p = svgRotatePointDeg(cx, cy, rotationDeg);
    minXp = Math.min(minXp, p.x);
    maxXp = Math.max(maxXp, p.x);
    minYp = Math.min(minYp, p.y);
    maxYp = Math.max(maxYp, p.y);
  }
  const p = Math.max(0, pad);
  return {
    x: minXp - p,
    y: minYp - p,
    w: maxXp - minXp + 2 * p,
    h: maxYp - minYp + 2 * p,
  };
}

/**
 * 환형 부채꼴(반지름 r1~r2, 전개각 spanDeg) 면적 중심이 **각 이등분선 위**에서 원점에서 떨어진 거리.
 * (inner+outer)/2 보다 바깥쪽(외호 쪽)에 있어, 십자 정렬 시 안쪽으로 치우침을 줄입니다.
 *
 * 대칭 부채꼴 [-β,β] 적분: r̄ = (2/3)·(r2³−r1³)/(r2²−r1²)·sin(β)/β , β = spanRad/2
 */
export function annularSectorCentroidRadius(
  innerR: number,
  outerR: number,
  spanDeg: number
): number {
  const r1 = innerR;
  const r2 = outerR;
  if (!(r2 > r1) || !(r2 > 0)) return r1;
  const spanRad = (spanDeg * Math.PI) / 180;
  if (spanRad <= 0) return (r1 + r2) / 2;
  const beta = spanRad / 2;
  const sinOverBeta = beta < 1e-8 ? 1 : Math.sin(beta) / beta;
  return (2 / 3) * ((r2 ** 3 - r1 ** 3) / (r2 ** 2 - r1 ** 2)) * sinOverBeta;
}

/**
 * 환형 섹터의 **면적 중심**(로컬 좌표)을 `diskFaceAlignmentRotationDeg` 등과 동일한 회전으로
 * 월드 좌표로 옮긴 점. 크롭·십자 정렬에 사용합니다.
 */
export function sectorVisualCenterWorld(
  innerR: number,
  outerR: number,
  startAngleDeg: number,
  endAngleDeg: number,
  blockRotationDeg: number
): { x: number; y: number } {
  const midA = (startAngleDeg + endAngleDeg) / 2;
  const spanDeg = endAngleDeg - startAngleDeg;
  const rCentroid = annularSectorCentroidRadius(innerR, outerR, spanDeg);
  const local = polarToSvg(rCentroid, midA);
  return svgRotatePointDeg(local.x, local.y, blockRotationDeg);
}

/**
 * `computeTightCropViewBox`가 감싸는 영역(패딩 포함)을 그대로 포함하면서,
 * 축정렬 viewBox의 **중심**을 `centerWorld`에 두도록 대칭 확장합니다.
 */
export function computeTightCropViewBoxAroundCenter(
  bbox: SvgBBox,
  rotationDeg: number,
  pad: number,
  centerWorld: { x: number; y: number }
): TightCropRect {
  const xmin = bbox.x;
  const ymin = bbox.y;
  const xmax = bbox.x + bbox.width;
  const ymax = bbox.y + bbox.height;
  const corners: [number, number][] = [
    [xmin, ymin],
    [xmax, ymin],
    [xmin, ymax],
    [xmax, ymax],
  ];
  let minXp = Infinity;
  let maxXp = -Infinity;
  let minYp = Infinity;
  let maxYp = -Infinity;
  for (const [cx, cy] of corners) {
    const rp = svgRotatePointDeg(cx, cy, rotationDeg);
    minXp = Math.min(minXp, rp.x);
    maxXp = Math.max(maxXp, rp.x);
    minYp = Math.min(minYp, rp.y);
    maxYp = Math.max(maxYp, rp.y);
  }
  const padPx = Math.max(0, pad);
  const left = minXp - padPx;
  const right = maxXp + padPx;
  const top = minYp - padPx;
  const bottom = maxYp + padPx;

  const { x: cx, y: cy } = centerWorld;
  const halfW = Math.max(cx - left, right - cx);
  const halfH = Math.max(cy - top, bottom - cy);

  return {
    x: cx - halfW,
    y: cy - halfH,
    w: 2 * halfW,
    h: 2 * halfH,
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

/**
 * 섹터(환형 부채꼴)에서 `feMorphology` 기반 코너 라운드를 적용할 때
 * 도형이 뭉개지지 않도록 "안전한 최대 반경"을 추정합니다.
 *
 * - 도형 두께: (outerR - innerR) / 2
 * - 섹터 폭(반지름 기준): chord/2 ~= r * sin(sectorAngle/2)
 *   => 최소 폭은 innerR에서 발생한다고 가정해 innerR 기반으로 캡핑합니다.
 */
export function cornerRoundMaxForSector(
  innerR: number,
  outerR: number,
  sectorAngleDeg: number,
  maxRound: number = 15
): number {
  const thickness = Math.max(0, outerR - innerR);
  const halfThickness = thickness / 2;

  const sectorAngleRad = (sectorAngleDeg * Math.PI) / 180;
  const chordHalfInner = innerR * Math.sin(sectorAngleRad / 2);

  const cap = Math.min(maxRound, halfThickness, chordHalfInner);
  if (!Number.isFinite(cap) || cap <= 0) return 1;
  return Math.max(1, Math.floor(cap));
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function svgAngleDeg(x: number, y: number): number {
  // svg: y down -> math angle uses -y
  return (Math.atan2(-y, x) * 180) / Math.PI;
}

function filletArcACommand(opts: {
  cx: number;
  cy: number;
  r: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  innerR: number;
  outerR: number;
  startAngleDeg: number;
  endAngleDeg: number;
}): string {
  const { cx, cy, r, from, to, innerR, outerR, startAngleDeg, endAngleDeg } = opts;
  const twoPi = Math.PI * 2;

  // Screen-space angles (SVG y is down). atan2 in screen-space increases clockwise.
  const aFrom = Math.atan2(from.y - cy, from.x - cx);
  const aTo = Math.atan2(to.y - cy, to.x - cx);

  // Positive direction (sweepFlag=1) extent:
  let deltaPos = (aTo - aFrom + twoPi) % twoPi; // [0, 2pi)
  const deltaNeg = twoPi - deltaPos; // [0, 2pi)

  const eps = 1e-6;
  const isInsideSector = (mx: number, my: number): boolean => {
    const mr = Math.hypot(mx, my);
    if (mr < innerR - 0.5 - eps) return false;
    if (mr > outerR + 0.5 + eps) return false;
    const ang = svgAngleDeg(mx, my);
    return angleInRange(ang, startAngleDeg, endAngleDeg);
  };

  const midPointFor = (usePositive: boolean): { mx: number; my: number; extent: number } => {
    const extent = usePositive ? deltaPos : deltaNeg;
    const midA = usePositive ? aFrom + extent / 2 : aFrom - extent / 2;
    const mx = cx + r * Math.cos(midA);
    const my = cy + r * Math.sin(midA);
    return { mx, my, extent };
  };

  const pos = midPointFor(true);
  const neg = midPointFor(false);
  const posInside = isInsideSector(pos.mx, pos.my);
  const negInside = isInsideSector(neg.mx, neg.my);

  let usePositive = posInside && !negInside;
  if (!usePositive && negInside && !posInside) usePositive = false;
  if (posInside === negInside) {
    // Both are inside or both outside: choose the shorter extent (minor arc).
    usePositive = pos.extent <= neg.extent;
  }

  const extent = usePositive ? deltaPos : deltaNeg;
  const largeArcFlag = extent > Math.PI ? 1 : 0;
  const sweepFlag = usePositive ? 1 : 0;

  return `A ${fmt(r)} ${fmt(r)} 0 ${largeArcFlag} ${sweepFlag} ${fmt(to.x)} ${fmt(to.y)}`;
}

/**
 * 환형 부채꼴(annulus sector)에서 코너 라운드를 "필터"가 아닌 "기하학적 path"로 생성합니다.
 *
 * 주의:
 * - 이 함수는 코너(outer arc <-> start radial, radial <-> inner arc 등)를 fillet(원호)로 근사합니다.
 * - `sectorAngleDeg`가 작을수록(현재 UI 범위: 90도 이하) 시각적으로 안정적입니다.
 */
export function roundedSectorPath(
  innerR: number,
  outerR: number,
  startAngleDeg: number,
  endAngleDeg: number,
  cornerRoundAmount: number
): string {
  const spanDeg = endAngleDeg - startAngleDeg;
  const sectorAngleDeg = spanDeg >= 0 ? spanDeg : spanDeg + 360;

  const rMax = cornerRoundMaxForSector(innerR, outerR, sectorAngleDeg, 15);
  const r = Math.min(Math.max(0, cornerRoundAmount), rMax);
  if (r <= 0 || !Number.isFinite(r)) return sectorPath(innerR, outerR, startAngleDeg, endAngleDeg);

  const Ro = outerR;
  const Ri = innerR;
  if (Ro - r <= 0 || Ri + r <= 0) return sectorPath(innerR, outerR, startAngleDeg, endAngleDeg);

  const outerDen = Ro - r;
  const innerDen = Ri + r;

  const deltaOut = Math.asin(clamp01(r / outerDen));
  const deltaIn = Math.asin(clamp01(r / innerDen));

  const a0 = startAngleDeg;
  const a1 = endAngleDeg;

  const a0Out = a0 + (deltaOut * 180) / Math.PI;
  const a0In = a0 + (deltaIn * 180) / Math.PI;
  const a1Out = a1 - (deltaOut * 180) / Math.PI;
  const a1In = a1 - (deltaIn * 180) / Math.PI;

  const outRadStart = (Ro - r) * Math.cos(deltaOut);
  const inRadStart = (Ri + r) * Math.cos(deltaIn);
  const outRadEnd = (Ro - r) * Math.cos(deltaOut);
  const inRadEnd = (Ri + r) * Math.cos(deltaIn);

  const C_outStart = polarToSvg(Ro - r, a0Out);
  const C_inStart = polarToSvg(Ri + r, a0In);
  const C_outEnd = polarToSvg(Ro - r, a1Out);
  const C_inEnd = polarToSvg(Ri + r, a1In);

  const P_inStart = polarToSvg(Ri, a0In);
  const P_inRadStart = polarToSvg(inRadStart, a0);
  const P_outRadStart = polarToSvg(outRadStart, a0);
  const P_outStart = polarToSvg(Ro, a0Out);

  const P_outEnd = polarToSvg(Ro, a1Out);
  const P_outRadEnd = polarToSvg(outRadEnd, a1);
  const P_inRadEnd = polarToSvg(inRadEnd, a1);
  const P_inEnd = polarToSvg(Ri, a1In);

  const outerArcStartAngle = a0Out;
  const outerArcEndAngle = a1Out;
  const outerLargeArc = Math.abs(outerArcEndAngle - outerArcStartAngle) > 180 ? 1 : 0;

  const innerArcEndAngle = a1In;
  const innerArcStartAngle = a0In;
  const innerLargeArc = Math.abs(innerArcEndAngle - innerArcStartAngle) > 180 ? 1 : 0;

  return [
    // Start: inner circle (at start corner)
    `M ${fmt(P_inStart.x)} ${fmt(P_inStart.y)}`,

    // Inner fillet: inner circle -> start radial
    filletArcACommand({
      cx: C_inStart.x,
      cy: C_inStart.y,
      r,
      from: P_inStart,
      to: P_inRadStart,
      innerR: Ri,
      outerR: Ro,
      startAngleDeg: a0,
      endAngleDeg: a1,
    }),

    // Straight radial segment (between the two fillets)
    `L ${fmt(P_outRadStart.x)} ${fmt(P_outRadStart.y)}`,

    // Outer fillet: start radial -> outer circle
    filletArcACommand({
      cx: C_outStart.x,
      cy: C_outStart.y,
      r,
      from: P_outRadStart,
      to: P_outStart,
      innerR: Ri,
      outerR: Ro,
      startAngleDeg: a0,
      endAngleDeg: a1,
    }),

    // Outer arc: start outer circle -> end outer circle
    `A ${fmt(Ro)} ${fmt(Ro)} 0 ${outerLargeArc} 0 ${fmt(P_outEnd.x)} ${fmt(P_outEnd.y)}`,

    // Outer fillet (end): outer circle -> end radial
    filletArcACommand({
      cx: C_outEnd.x,
      cy: C_outEnd.y,
      r,
      from: P_outEnd,
      to: P_outRadEnd,
      innerR: Ri,
      outerR: Ro,
      startAngleDeg: a0,
      endAngleDeg: a1,
    }),

    // Straight radial segment down
    `L ${fmt(P_inRadEnd.x)} ${fmt(P_inRadEnd.y)}`,

    // Inner fillet (end): end radial -> inner circle
    filletArcACommand({
      cx: C_inEnd.x,
      cy: C_inEnd.y,
      r,
      from: P_inRadEnd,
      to: P_inEnd,
      innerR: Ri,
      outerR: Ro,
      startAngleDeg: a0,
      endAngleDeg: a1,
    }),

    // Inner arc: end inner circle -> start inner circle
    `A ${fmt(Ri)} ${fmt(Ri)} 0 ${innerLargeArc} 1 ${fmt(P_inStart.x)} ${fmt(
      P_inStart.y
    )}`,

    "Z",
  ].join(" ");
}
