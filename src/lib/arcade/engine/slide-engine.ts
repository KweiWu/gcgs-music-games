
import type { ZoneId } from "../types";

export interface SlidePoint {
  x: number;
  y: number;
}

export interface SlidePath {
  start: SlidePoint;
  end: SlidePoint;
}

export interface SlideProgress {
  progress: number;
  x: number;
  y: number;
  completed: boolean;
}

export const SLIDE_ZONES: Record<ZoneId, SlidePoint> = {
  A1: { x: 50, y: 8 },
  A2: { x: 80, y: 20 },
  A3: { x: 92, y: 50 },
  A4: { x: 80, y: 80 },
  A5: { x: 50, y: 92 },
  A6: { x: 20, y: 80 },
  A7: { x: 8, y: 50 },
  A8: { x: 20, y: 20 },
  C: { x: 50, y: 50 },
};

export function getSlidePath(
  startZone: ZoneId,
  endZone: ZoneId
): SlidePath {
  return {
    start: SLIDE_ZONES[startZone],
    end: SLIDE_ZONES[endZone],
  };
}

export function getSlideProgress(
  currentTime: number,
  startTime: number,
  duration: number,
  path: SlidePath
): SlideProgress {
  const progress =
    duration <= 0
      ? 1
      : Math.max(
          0,
          Math.min(1, (currentTime - startTime) / duration)
        );

  return {
    progress,
    x: path.start.x + (path.end.x - path.start.x) * progress,
    y: path.start.y + (path.end.y - path.start.y) * progress,
    completed: progress >= 1,
  };
}

export function isPointNearZone(
  point: SlidePoint,
  zone: ZoneId,
  tolerance = 12
): boolean {
  const target = SLIDE_ZONES[zone];

  return (
    Math.hypot(
      point.x - target.x,
      point.y - target.y
    ) <= tolerance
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
