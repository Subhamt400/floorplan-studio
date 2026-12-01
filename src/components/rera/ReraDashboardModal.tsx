"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { quoteReraFee, evaluateReraApplicability } from "@/engine/rera/applicability";
import { calculateUnitReraAreas, type UnitReraAreas } from "@/engine/rera/carpetArea";
import { sqMToSqFt } from "@/engine/geometry/units";
import { cn } from "@/lib/utils";
import { useFloorplanStore } from "@/store/useFloorplanStore";
import type { Floor, Unit } from "@/types/floorplan";

type AreaUnit = "sqm" | "sqft";

/** Compliance-bar control. Opens the disclosure dialog. */
export function ReraHudBadge() {
  const [open, setOpen] = useState(false);
  const applicable = useReraApplicability().isApplicable;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium",
          applicable
            ? "border-amber-300 bg-amber-50 text-indigo-950"
            : "border-zinc-200 bg-zinc-100 text-zinc-500",
        )}
      >
        {applicable ? "WB RERA Mandatory" : "RERA: Exempt"}
      </button>
      {open ? <ReraDashboardModal onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function ReraDashboardModal({ onClose }: { onClose: () => void }) {
  const applicability = useReraApplicability();
  const isProjectForSale = useFloorplanStore((state) => state.isProjectForSale);
  const toggleProjectForSale = useFloorplanStore((state) => state.toggleProjectForSale);
  const buildingUse = useFloorplanStore((state) => state.buildingUse);
  const plotAreaSqM = useFloorplanStore((state) => state.plot.areaSqM);
  const fee = useMemo(() => quoteReraFee(plotAreaSqM, buildingUse), [plotAreaSqM, buildingUse]);
  const rows = useDisclosureRows();
  const [areaUnit, setAreaUnit] = useState<AreaUnit>("sqm");

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const unitLabel = areaUnit === "sqm" ? "sq m" : "sq ft";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rera-dashboard-title"
        className="my-auto w-full max-w-4xl rounded-xl bg-background p-5 text-foreground shadow-xl ring-1 ring-foreground/10"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">West Bengal</p>
            <h2 id="rera-dashboard-title" className="text-lg font-semibold tracking-tight">
              RERA disclosure
            </h2>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <section className="rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/10">
            <p className="text-sm font-medium">Is this project being built for sale/marketing?</p>
            <div className="mt-3 flex w-fit rounded-lg bg-muted p-0.5" role="group" aria-label="Project for sale">
              <ToggleButton pressed={isProjectForSale} onClick={() => { if (!isProjectForSale) toggleProjectForSale(); }}>
                Yes
              </ToggleButton>
              <ToggleButton pressed={!isProjectForSale} onClick={() => { if (isProjectForSale) toggleProjectForSale(); }}>
                No
              </ToggleButton>
            </div>
            <p className={cn("mt-4 text-sm font-semibold", applicability.isApplicable ? "text-amber-800" : "text-muted-foreground")}>
              {applicability.isApplicable ? "WB RERA mandatory" : "Exempt"}
            </p>
            {applicability.triggers.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-foreground">
                {applicability.triggers.map((trigger) => (
                  <li key={trigger}>{trigger}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">Plot area is within 500 sq m and the unit count is within 8.</p>
            )}
            {!applicability.isApplicable && applicability.triggers.length > 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">Those thresholds apply only when the project is for sale.</p>
            ) : null}
          </section>

          <section className="rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/10">
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Estimated registration fee</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{formatInr(fee.estimatedFeeInr)}</p>
            <p className="mt-2 text-sm text-foreground">{fee.schedule}</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              ₹{formatNumber(fee.rateInrPerSqm, 0)} / m² × {formatNumber(fee.chargeableAreaSqm, 2)} m² = {formatInr(fee.estimatedFeeInr)}
            </p>
          </section>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Unit-wise schedule</h3>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-muted p-0.5" role="group" aria-label="Area unit">
              <ToggleButton pressed={areaUnit === "sqm"} onClick={() => setAreaUnit("sqm")}>
                Sq. m.
              </ToggleButton>
              <ToggleButton pressed={areaUnit === "sqft"} onClick={() => setAreaUnit("sqft")}>
                Sq. ft.
              </ToggleButton>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => downloadDisclosureCsv(rows, areaUnit)}>
              <Download />
              Export Disclosure CSV
            </Button>
          </div>
        </div>

        <div className="mt-2 overflow-x-auto rounded-xl ring-1 ring-foreground/10">
          <table className="w-full min-w-[40rem] border-collapse text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Unit</th>
                <th className="px-3 py-2 font-medium">Floor</th>
                <th className="px-3 py-2 text-right font-medium">RERA carpet ({unitLabel})</th>
                <th className="px-3 py-2 text-right font-medium">Exclusive balcony / terrace ({unitLabel})</th>
                <th className="px-3 py-2 text-right font-medium">Built-up ({unitLabel})</th>
                <th className="px-3 py-2 text-right font-medium">Common area share ({unitLabel})</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                    No units yet. Create one from a room in the inspector.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.unitId} className="border-t border-border">
                    <td className="px-3 py-2 font-medium">{row.name}</td>
                    <td className="px-3 py-2">{row.floorName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatArea(row.areas.reraCarpetAreaSqm, areaUnit)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatArea(row.areas.exclusiveBalconySqm, areaUnit)} / {formatArea(row.areas.exclusiveTerraceSqm, areaUnit)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatArea(row.areas.builtUpAreaSqm, areaUnit)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatArea(row.areas.commonAreaShareSqm, areaUnit)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface DisclosureRow {
  unitId: string;
  name: string;
  floorName: string;
  areas: UnitReraAreas;
}

function useReraApplicability() {
  const plotAreaSqM = useFloorplanStore((state) => state.plot.areaSqM);
  const units = useFloorplanStore((state) => state.units);
  const buildingUse = useFloorplanStore((state) => state.buildingUse);
  const isProjectForSale = useFloorplanStore((state) => state.isProjectForSale);
  return useMemo(
    () => evaluateReraApplicability(plotAreaSqM, units.length, buildingUse, isProjectForSale),
    [plotAreaSqM, units.length, buildingUse, isProjectForSale],
  );
}

function useDisclosureRows(): DisclosureRow[] {
  const floors = useFloorplanStore((state) => state.floors);
  const units = useFloorplanStore((state) => state.units);
  return useMemo(() => disclosureRows(floors, units), [floors, units]);
}

function disclosureRows(floors: readonly Floor[], units: readonly Unit[]): DisclosureRow[] {
  const floorById = new Map(floors.map((floor) => [floor.id, floor]));
  const calculated = calculateUnitReraAreas(
    floors,
    units.map((unit) => ({
      id: unit.id,
      roomIds: floors.flatMap((floor) => floor.rooms.filter((room) => room.unitId === unit.id).map((room) => room.id)),
    })),
  );
  const areaByUnit = new Map(calculated.map((areas) => [areas.unitId, areas]));
  return [...units]
    .sort((a, b) => (floorById.get(a.floorId)?.level ?? 0) - (floorById.get(b.floorId)?.level ?? 0) || a.name.localeCompare(b.name))
    .map((unit) => ({
      unitId: unit.id,
      name: unit.name,
      floorName: floorById.get(unit.floorId)?.name ?? "—",
      areas: areaByUnit.get(unit.id) ?? emptyAreas(unit.id),
    }));
}

function emptyAreas(unitId: string): UnitReraAreas {
  return {
    unitId,
    reraCarpetAreaSqm: 0,
    exclusiveBalconySqm: 0,
    exclusiveTerraceSqm: 0,
    builtUpAreaSqm: 0,
    commonAreaShareSqm: 0,
  };
}

function ToggleButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "h-7 rounded-md px-2.5 text-xs font-medium",
        pressed ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function formatArea(sqm: number, unit: AreaUnit): string {
  const value = unit === "sqm" ? sqm : sqMToSqFt(sqm);
  return formatNumber(value, 2);
}

function formatNumber(value: number, digits: number): string {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function formatInr(value: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function downloadDisclosureCsv(rows: readonly DisclosureRow[], unit: AreaUnit): void {
  const suffix = unit === "sqm" ? "sq m" : "sq ft";
  const header = [
    "Unit",
    "Floor",
    `RERA Carpet Area (${suffix})`,
    `Exclusive Balcony (${suffix})`,
    `Exclusive Terrace (${suffix})`,
    `Built-Up Area (${suffix})`,
    `Common Area Share (${suffix})`,
  ];
  const lines = [
    header,
    ...rows.map((row) => [
      row.name,
      row.floorName,
      formatArea(row.areas.reraCarpetAreaSqm, unit),
      formatArea(row.areas.exclusiveBalconySqm, unit),
      formatArea(row.areas.exclusiveTerraceSqm, unit),
      formatArea(row.areas.builtUpAreaSqm, unit),
      formatArea(row.areas.commonAreaShareSqm, unit),
    ]),
  ];
  const csv = lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "wb-rera-disclosure.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}
