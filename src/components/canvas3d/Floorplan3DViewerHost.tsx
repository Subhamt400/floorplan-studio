"use client";

import dynamic from "next/dynamic";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

const Floorplan3DViewer = dynamic(
  () => import("@/components/canvas3d/Floorplan3DViewer").then((mod) => mod.Floorplan3DViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-background text-sm text-muted-foreground">
        Loading 3D architectural preview...
      </div>
    ),
  },
);

/** Client-only mount. Next never server-renders react-three-fiber. */
export function Floorplan3DViewerHost() {
  return (
    <div className="absolute inset-0" data-canvas="three">
      <ErrorBoundary fallback={
        <div className="flex h-full w-full items-center justify-center bg-background p-4 text-center">
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 max-w-md">
            <h3 className="text-lg font-semibold text-destructive">3D Viewer Error</h3>
            <p className="mt-2 text-sm text-muted-foreground">The 3D viewer encountered an issue. Please try switching back to 2D view.</p>
          </div>
        </div>
      }>
        <Floorplan3DViewer />
      </ErrorBoundary>
    </div>
  );
}