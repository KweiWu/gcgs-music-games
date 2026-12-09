import type { Chart } from "../types";

const beat = 60000 / 120;

export const TEST_CHART: Chart = {
  id: "original-test-01",
  title: "Neon Pulse",
  artist: "Campus Arcade Original",
  bpm: 120,
  offset: 2000,

  notes: [
    {
      id: "n01",
      type: "tap",
      zone: "A1",
      time: beat * 0,
      duration: 0,
    },
    {
      id: "n02",
      type: "tap",
      zone: "A3",
      time: beat * 1,
      duration: 0,
    },
    {
      id: "n03",
      type: "tap",
      zone: "A5",
      time: beat * 2,
      duration: 0,
    },
    {
      id: "n04",
      type: "tap",
      zone: "A7",
      time: beat * 3,
      duration: 0,
    },
    {
      id: "n05",
      type: "tap",
      zone: "A2",
      time: beat * 4,
      duration: 0,
    },
    {
      id: "n06",
      type: "tap",
      zone: "A4",
      time: beat * 5,
      duration: 0,
    },
    {
      id: "n07",
      type: "tap",
      zone: "A6",
      time: beat * 6,
      duration: 0,
    },
    {
      id: "n08",
      type: "tap",
      zone: "A8",
      time: beat * 7,
      duration: 0,
    },
    {
      id: "n09",
      type: "hold",
      zone: "A1",
      time: beat * 8,
      duration: beat * 2,
    },
    {
      id: "n10",
      type: "hold",
      zone: "A5",
      time: beat * 8,
      duration: beat * 2,
    },
    {
      id: "n11",
      type: "tap",
      zone: "A3",
      time: beat * 11,
      duration: 0,
    },
    {
      id: "n11b",
      type: "tap",
      zone: "A6",
      time: beat * 11,
      duration: 0,
    },
    {
      id: "n12",
      type: "tap",
      zone: "A7",
      time: beat * 12,
      duration: 0,
      isBreak: true,
    },
    {
      id: "n13",
      type: "touch",
      zone: "C",
      time: beat * 13,
      duration: 0,
      isFirework: true,
    },

    // Slide: A1 to A3
    {
      id: "n14",
      type: "slide",
      zone: "A1",
      endZone: "A3",
      time: beat * 15,
      duration: beat * 2,
    },

    // Slide: A5 to A7 (clockwise arc)
    {
      id: "n15",
      type: "slide",
      zone: "A5",
      endZone: "A7",
      slideShape: "arc-cw",
      time: beat * 19,
      duration: beat * 2,
    },
  ],
};