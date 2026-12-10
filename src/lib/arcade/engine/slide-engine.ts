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
  // 外圈按键判定点 A1–A8（12 点右侧起顺时针，精准落在 r=36.8 的 52cm 内屏判定环上）
  A1: { x: 64.08, y: 16.0 },
  A2: { x: 84.0, y: 35.92 },
  A3: { x: 84.0, y: 64.08 },
  A4: { x: 64.08, y: 84.0 },
  A5: { x: 35.92, y: 84.0 },
  A6: { x: 16.0, y: 64.08 },
  A7: { x: 16.0, y: 35.92 },
  A8: { x: 35.92, y: 16.0 },
  // 内圈八边形感应区 B1–B8（r = 16.4，与 A1–A8 同角度）
  B1: { x: 56.28, y: 34.85 },
  B2: { x: 65.15, y: 43.72 },
  B3: { x: 65.15, y: 56.28 },
  B4: { x: 56.28, y: 65.15 },
  B5: { x: 43.72, y: 65.15 },
  B6: { x: 34.85, y: 56.28 },
  B7: { x: 34.85, y: 43.72 },
  B8: { x: 43.72, y: 34.85 },
  // 外圈边界扇形感应区 D1–D8（r = 31.8，12 点起顺时针位于相邻 A 区之间）
  D1: { x: 50, y: 18.2 },
  D2: { x: 72.49, y: 27.51 },
  D3: { x: 81.8, y: 50 },
  D4: { x: 72.49, y: 72.49 },
  D5: { x: 50, y: 81.8 },
  D6: { x: 27.51, y: 72.49 },
  D7: { x: 18.2, y: 50 },
  D8: { x: 27.51, y: 27.51 },
  // 中圈菱形/方形感应区 E1–E8（r = 23.4，与 D1–D8 同角度）
  E1: { x: 50, y: 26.6 },
  E2: { x: 66.55, y: 33.45 },
  E3: { x: 73.4, y: 50 },
  E4: { x: 66.55, y: 66.55 },
  E5: { x: 50, y: 73.4 },
  E6: { x: 33.45, y: 66.55 },
  E7: { x: 26.6, y: 50 },
  E8: { x: 33.45, y: 33.45 },
  // 中心八边形感应区 C（C1/C2）
  C: { x: 50, y: 50 },
};

/**
 * Maps an arena point (0..100%) to the official maimai DX sensor region
 * (C, B1-B8, E1-E8, A1-A8, D1-D8) using the concentric ring geometry.
 */
export function getSensorZoneAtPoint(point: SlidePoint): ZoneId | null {
  const dx = point.x - 50;
  const dy = point.y - 50;
  const r = Math.hypot(dx, dy);

  if (r > 43) return null;
  if (r <= 9.5) return "C";

  // Clockwise degrees from 12 o'clock: [0, 360)
  const cwDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;

  // Inner B1-B8 ring (octagons centered at 22.5 + k*45 deg)
  if (r <= 21) {
    const idx = Math.floor(cwDeg / 45) % 8;
    return `B${idx + 1}` as ZoneId;
  }

  // Mid E1-E8 ring (diamonds/squares centered at k*45 deg)
  if (r <= 27.5) {
    const shifted = (cwDeg + 22.5) % 360;
    const idx = Math.floor(shifted / 45) % 8;
    const angleDist = Math.abs((shifted % 45) - 22.5);
    if (angleDist <= 14) {
      return `E${idx + 1}` as ZoneId;
    }
    const bIdx = Math.floor(cwDeg / 45) % 8;
    return `B${bIdx + 1}` as ZoneId;
  }

  // Outer 16-wedge ring alternating D1 (0 deg), A1 (22.5 deg), D2 (45 deg)...
  const sector16 = Math.floor(((cwDeg + 11.25) % 360) / 22.5);
  if (sector16 % 2 === 0) {
    return `D${sector16 / 2 + 1}` as ZoneId;
  }
  return `A${Math.floor(sector16 / 2) + 1}` as ZoneId;
}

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

/**
 * Advances sequential Slide wipe progress (0..1) along a SlidePath when a
 * pointer touches/sweeps near checkpoints ahead of `currentProgress`.
 * Caps single-step lookahead to 0.42 so full-circle slides cannot be cheesed,
 * while fast palm sweeps on whiteboards advance smoothly.
 */
export function advanceSlideProgress(
  path: SlidePath,
  point: SlidePoint,
  currentProgress: number,
  tolerance = 19
): number {
  const steps = 16;
  const maxLookahead = Math.min(1, currentProgress + 0.42);
  let nextProgress = currentProgress;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (t < currentProgress - 0.05 || t > maxLookahead) continue;

    const pt = getSlidePointAt(path, t);
    if (Math.hypot(point.x - pt.x, point.y - pt.y) <= tolerance) {
      if (t > nextProgress) {
        nextProgress = t;
      }
    }
  }

  return nextProgress;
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
