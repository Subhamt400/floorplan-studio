"use client";

import dynamic from "next/dynamic";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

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
      <ErrorBoundary fallback={
        <div className="flex h-full w-full items-center justify-center bg-background p-4 text-center">
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 max-w-md">
            <h3 className="text-lg font-semibold text-destructive">2D Canvas Error</h3>
            <p className="mt-2 text-sm text-muted-foreground">The drawing canvas encountered an issue. Please refresh the page.</p>
          </div>
        </div>
      }>
        <FloorplanCanvas />
      </ErrorBoundary>
    </div>
  );
}
