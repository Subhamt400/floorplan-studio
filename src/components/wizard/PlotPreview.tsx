"use client";

import { insetFromFront } from "@/engine/geometry/polygon";
import type { PlotComplianceEvaluation } from "@/engine/rules/types";
import type { Facing } from "@/components/wizard/draft";

const VIEW = 320;
const PADDING = 46;

export function PlotPreview({
  widthM,
  depthM,
  facing,
  setbacks,
}: {
  widthM: number;
  depthM: number;
  facing: Facing;
  setbacks: PlotComplianceEvaluation["setbacks"] | null;
}) {
  if (widthM <= 0 || depthM <= 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 text-sm text-muted-foreground">
        Enter width and depth to preview the plot.
      </div>
    );
  }

  const inner = VIEW - PADDING * 2;
  const scale = inner / Math.max(widthM, depthM);
  const plotW = widthM * scale;
  const plotH = depthM * scale;
  const originX = (VIEW - plotW) / 2;
  const originY = (VIEW - plotH) / 2;

  const sx = (x: number) => originX + x * scale;
  const sy = (y: number) => originY + (depthM - y) * scale;

  const envelope =
    setbacks == null
      ? null
      : insetFromFront(
          { minX: 0, minY: 0, maxX: widthM, maxY: depthM },
          facing,
          setbacks,
        );

  const buildable =
    envelope && envelope.width > 0 && envelope.height > 0
      ? {
          x: sx(envelope.x),
          y: sy(envelope.y + envelope.height),
          width: envelope.width * scale,
          height: envelope.height * scale,
        }
      : null;

  return (
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      className="h-72 w-full"
      role="img"
      aria-label={`Plot preview with the road on the ${facing} side`}
    >
      <rect width={VIEW} height={VIEW} rx="12" className="fill-muted/50" />
      <text x={VIEW / 2} y="18" textAnchor="middle" className="fill-muted-foreground text-[11px]">
        N
      </text>
      <Road facing={facing} x={originX} y={originY} width={plotW} height={plotH} />
      <rect x={originX} y={originY} width={plotW} height={plotH} className="fill-[#f3eee6] stroke-border" />
      {buildable ? (
        <rect
          x={buildable.x}
          y={buildable.y}
          width={buildable.width}
          height={buildable.height}
          className="fill-background stroke-foreground/30"
        />
      ) : null}
    </svg>
  );
}

function Road({
  facing,
  x,
  y,
  width,
  height,
}: {
  facing: Facing;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const band = 16;
  const gap = 6;
  const rect = {
    north: { x, y: y - gap - band, width, height: band },
    south: { x, y: y + height + gap, width, height: band },
    west: { x: x - gap - band, y, width: band, height },
    east: { x: x + width + gap, y, width: band, height },
  }[facing];

  const labelX = rect.x + rect.width / 2;
  const labelY = rect.y + rect.height / 2 + 3;

  return (
    <g>
      <rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx="3" className="fill-[#d5dee8]" />
      <text x={labelX} y={labelY} textAnchor="middle" className="fill-foreground/70 text-[9px]">
        Road
      </text>
    </g>
  );
}
