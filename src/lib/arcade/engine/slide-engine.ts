import type { SlideSegment, SlideShape, ZoneId } from "../types";

export interface SlidePoint {
  x: number;
  y: number;
}

interface SegmentGeometry {
  shape: SlideShape;
  start: SlidePoint;
  end: SlidePoint;
  startAngle: number;
  deltaAngle: number;
  radius: number;
  length: number;
}

export interface SlidePath {
  start: SlidePoint;
  end: SlidePoint;
  shape: SlideShape;
  segments: SegmentGeometry[];
  // Total path length in arena percentage units.
  length: number;
}

export interface SlideProgress {
  progress: number;
  x: number;
  y: number;
  angleDeg: number;
  completed: boolean;
}

/**
 * 八方向按键的统一坐标（与舞萌 DX 实机一致）。
 *
 * A1 位于 12 点钟方向右侧，按顺时针依次为 A2 … A8，
 * A8 位于 12 点钟方向左侧。
 *
 * 八个外围按键的中心点位于同一圆周，
 * 相邻按键之间的圆心角为 45 度。
 */
export const SLIDE_ZONES: Record<ZoneId, SlidePoint> = {
  // 外圈按键判定点 A1–A8（12 点右侧起顺时针，精准落在 r=38.8 判定环上）
  A1: { x: 64.85, y: 14.15 },
  A2: { x: 85.85, y: 35.15 },
  A3: { x: 85.85, y: 64.85 },
  A4: { x: 64.85, y: 85.85 },
  A5: { x: 35.15, y: 85.85 },
  A6: { x: 14.15, y: 64.85 },
  A7: { x: 14.15, y: 35.15 },
  A8: { x: 35.15, y: 14.15 },
  // 内圈触控区 B1–B8（与 A1–A8 同角度）
  B1: { x: 58, y: 30 },
  B2: { x: 70, y: 42 },
  B3: { x: 70, y: 58 },
  B4: { x: 58, y: 70 },
  B5: { x: 42, y: 70 },
  B6: { x: 30, y: 58 },
  B7: { x: 30, y: 42 },
  B8: { x: 42, y: 30 },
  // 外圈边界触控区 D1–D8（12 点起顺时针，位于相邻 A 键之间）
  D1: { x: 50, y: 9 },
  D2: { x: 79, y: 21 },
  D3: { x: 91, y: 50 },
  D4: { x: 79, y: 79 },
  D5: { x: 50, y: 91 },
  D6: { x: 21, y: 79 },
  D7: { x: 9, y: 50 },
  D8: { x: 21, y: 21 },
  // 内圈边界触控区 E1–E8（与 D1–D8 同角度）
  E1: { x: 50, y: 26 },
  E2: { x: 67, y: 33 },
  E3: { x: 74, y: 50 },
  E4: { x: 67, y: 67 },
  E5: { x: 50, y: 74 },
  E6: { x: 33, y: 67 },
  E7: { x: 26, y: 50 },
  E8: { x: 33, y: 33 },
  // 中心区 C
  C: { x: 50, y: 50 },
};

function buildSegment(
  from: ZoneId,
  to: ZoneId,
  shape: SlideShape
): SegmentGeometry {
  const start = SLIDE_ZONES[from];
  const end = SLIDE_ZONES[to];

  // Arcs only make sense between two ring positions.
  const effectiveShape: SlideShape =
    from === "C" || to === "C" ? "straight" : shape;

  if (effectiveShape === "straight") {
    return {
      shape: "straight",
      start,
      end,
      startAngle: 0,
      deltaAngle: 0,
      radius: 0,
      length: Math.hypot(end.x - start.x, end.y - start.y),
    };
  }

  const startAngle = Math.atan2(start.y - 50, start.x - 50);
  const endAngle = Math.atan2(end.y - 50, end.x - 50);
  const radius = Math.hypot(start.x - 50, start.y - 50);

  let deltaAngle = endAngle - startAngle;

  // Screen y points down, so a positive angle delta is clockwise.
  if (effectiveShape === "arc-cw") {
    while (deltaAngle <= 0.001) deltaAngle += Math.PI * 2;
  } else {
    while (deltaAngle >= -0.001) deltaAngle -= Math.PI * 2;
  }

  return {
    shape: effectiveShape,
    start,
    end,
    startAngle,
    deltaAngle,
    radius,
    length: Math.abs(deltaAngle) * radius,
  };
}

export function getSlidePath(
  startZone: ZoneId,
  endZone: ZoneId,
  shape: SlideShape = "straight",
  segments?: SlideSegment[]
): SlidePath {
  const definitions =
    segments && segments.length > 0
      ? segments
      : [{ from: startZone, to: endZone, shape }];

  const geometries = definitions.map((segment) =>
    buildSegment(segment.from, segment.to, segment.shape)
  );

  return {
    start: geometries[0].start,
    end: geometries[geometries.length - 1].end,
    shape: geometries[0].shape,
    segments: geometries,
    length: geometries.reduce((sum, item) => sum + item.length, 0),
  };
}

function pointOnSegment(
  segment: SegmentGeometry,
  t: number
): { x: number; y: number; angleDeg: number } {
  if (segment.shape === "straight") {
    const dx = segment.end.x - segment.start.x;
    const dy = segment.end.y - segment.start.y;

    return {
      x: segment.start.x + dx * t,
      y: segment.start.y + dy * t,
      angleDeg: Math.atan2(dy, dx) * (180 / Math.PI),
    };
  }

  const theta = segment.startAngle + segment.deltaAngle * t;
  const tangent =
    theta + (segment.deltaAngle >= 0 ? Math.PI / 2 : -Math.PI / 2);

  return {
    x: 50 + Math.cos(theta) * segment.radius,
    y: 50 + Math.sin(theta) * segment.radius,
    angleDeg: tangent * (180 / Math.PI),
  };
}

export function getSlidePointAt(
  path: SlidePath,
  progress: number
): { x: number; y: number; angleDeg: number } {
  const t = Math.max(0, Math.min(1, progress));

  if (path.length <= 0) {
    return pointOnSegment(path.segments[0], t);
  }

  let remaining = t * path.length;

  for (let i = 0; i < path.segments.length; i += 1) {
    const segment = path.segments[i];
    const isLast = i === path.segments.length - 1;

    if (remaining <= segment.length || isLast) {
      const local =
        segment.length > 0
          ? Math.min(1, remaining / segment.length)
          : 1;

      return pointOnSegment(segment, local);
    }

    remaining -= segment.length;
  }

  return pointOnSegment(path.segments[path.segments.length - 1], 1);
}

export function getSlideProgress(
  currentTime: number,
  moveStartTime: number,
  moveDuration: number,
  path: SlidePath
): SlideProgress {
  const progress =
    moveDuration <= 0
      ? 1
      : Math.max(
          0,
          Math.min(1, (currentTime - moveStartTime) / moveDuration)
        );

  const point = getSlidePointAt(path, progress);

  return {
    progress,
    x: point.x,
    y: point.y,
    angleDeg: point.angleDeg,
    completed: progress >= 1,
  };
}

export function getSlideSamplePoints(
  path: SlidePath,
  count: number
): { x: number; y: number; angleDeg: number }[] {
  const safeCount = Math.max(2, count);
  const points: { x: number; y: number; angleDeg: number }[] = [];

  for (let i = 1; i < safeCount - 1; i += 1) {
    points.push(getSlidePointAt(path, i / (safeCount - 1)));
  }

  return points;
}

export function isPointNearZone(
  point: SlidePoint,
  zone: ZoneId,
  tolerance = 12
): boolean {
  const target = SLIDE_ZONES[zone];

  return (
    Math.hypot(point.x - target.x, point.y - target.y) <= tolerance
  );
}

export function getNearestSlideZone(
  point: SlidePoint,
  tolerance = 12
): ZoneId | null {
  let nearest: ZoneId | null = null;
  let nearestDistance = tolerance;

  for (const zone of Object.keys(SLIDE_ZONES) as ZoneId[]) {
    const target = SLIDE_ZONES[zone];

    const distance = Math.hypot(
      point.x - target.x,
      point.y - target.y
    );

    if (distance <= nearestDistance) {
      nearest = zone;
      nearestDistance = distance;
    }
  }

  return nearest;
}
