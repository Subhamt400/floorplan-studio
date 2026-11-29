"use client";

import dynamic from "next/dynamic";

const FloorplanCanvas = dynamic(
  () => import("@/components/canvas/FloorplanCanvas").then((mod) => mod.FloorplanCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-background text-sm text-muted-foreground">
        Opening the drawing canvas
      </div>
    ),
  },
);

/** Client-only mount. Next never server-renders react-konva. */
export function FloorplanCanvasHost() {
  return (
    <div className="absolute inset-0" data-canvas="konva">
      <FloorplanCanvas />
    </div>
  );
}
