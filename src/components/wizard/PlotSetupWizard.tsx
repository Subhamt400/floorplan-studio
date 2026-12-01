"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Blocks,
  Factory,
  House,
  Ruler,
  Store,
  TriangleAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PlotPreview } from "@/components/wizard/PlotPreview";
import {
  FLOOR_TO_FLOOR_M,
  facingFromEdge,
  floorLabel,
  floorsForCount,
  formatAreaSqFt,
  formatAreaSqM,
  formatKathaChhatak,
  formatLength,
  measurePlot,
  rectanglePlot,
  toMeters,
  type Facing,
} from "@/components/wizard/draft";
import { convertLength, type LengthUnit } from "@/engine/geometry/units";
import { evaluatePlotCompliance } from "@/engine/rules/evaluator";
import type { BuildingUseGroup, JurisdictionId, PlotComplianceEvaluation } from "@/engine/rules/types";
import { useFloorplanStore } from "@/store/useFloorplanStore";
import { cn } from "@/lib/utils";

const JURISDICTIONS: { id: JurisdictionId; label: string; name: string }[] = [
  { id: "kmc", label: "KMC", name: "Kolkata Municipal Corporation" },
  { id: "hmc", label: "HMC", name: "Howrah Municipal Corporation" },
  { id: "wb-municipal-2007", label: "WB Municipality", name: "West Bengal Municipal Rules, 2007" },
];

const JURISDICTION_ITEMS = Object.fromEntries(JURISDICTIONS.map((item) => [item.id, item.name]));

const USES: {
  id: BuildingUseGroup;
  title: string;
  detail: string;
  icon: typeof House;
}[] = [
  { id: "residential", title: "Home", detail: "Residential", icon: House },
  { id: "commercial", title: "Store / Commercial", detail: "Shops and business", icon: Store },
  { id: "industrial", title: "Factory / Industrial", detail: "Works and storage", icon: Factory },
  { id: "mixed", title: "Mixed-use", detail: "More than one use", icon: Blocks },
];

const FACINGS: Facing[] = ["north", "east", "south", "west"];

const FLOOR_OPTIONS = [1, 2, 3, 4, 5];

interface Draft {
  jurisdictionId: JurisdictionId;
  buildingUse: BuildingUseGroup;
  unit: LengthUnit;
  widthText: string;
  depthText: string;
  roadText: string;
  widthM: number | null;
  depthM: number | null;
  roadM: number | null;
  facing: Facing;
  floorCount: number;
}

function initialDraft(): Draft {
  const state = useFloorplanStore.getState();
  const measured = measurePlot(state.plot);
  const hasPlot = measured != null && state.plot.areaSqM > 0;
  const unit: LengthUnit = hasPlot && state.displayUnit === "m" ? "m" : "ft";

  const widthM = hasPlot && measured ? measured.widthM : (toMeters("30", "ft") ?? 0);
  const depthM = hasPlot && measured ? measured.depthM : (toMeters("40", "ft") ?? 0);
  const roadM =
    hasPlot && state.plot.abuttingRoadWidthM > 0 ? state.plot.abuttingRoadWidthM : (toMeters("16", "ft") ?? 0);

  return {
    jurisdictionId: hasPlot ? state.plot.jurisdictionId : "kmc",
    buildingUse: hasPlot ? state.buildingUse : "residential",
    unit,
    widthText: formatLength(convertLength(widthM, "m", unit)),
    depthText: formatLength(convertLength(depthM, "m", unit)),
    roadText: formatLength(convertLength(roadM, "m", unit)),
    widthM,
    depthM,
    roadM,
    facing: hasPlot ? facingFromEdge(state.plot.frontEdgeIndex) : "south",
    floorCount: hasPlot && state.floors.length > 0 ? Math.min(5, Math.max(1, state.floors.length)) : 1,
  };
}

export function PlotSetupWizard() {
  const router = useRouter();
  const setPlotConfig = useFloorplanStore((state) => state.setPlotConfig);
  const setDisplayUnit = useFloorplanStore((state) => state.setDisplayUnit);
  const completeWizard = useFloorplanStore((state) => state.completeWizard);
  const [draft, setDraft] = useState<Draft>(initialDraft);

  const { widthM, depthM, roadM } = draft;
  const ready = widthM != null && depthM != null && roadM != null;

  const compliance = useMemo(() => {
    if (widthM == null || depthM == null || roadM == null) {
      return null;
    }
    const plot = rectanglePlot({
      widthM,
      depthM,
      roadWidthM: roadM,
      facing: draft.facing,
      jurisdictionId: draft.jurisdictionId,
    });
    return evaluatePlotCompliance(plot, draft.buildingUse, floorsForCount(draft.floorCount));
  }, [widthM, depthM, roadM, draft.facing, draft.jurisdictionId, draft.buildingUse, draft.floorCount]);

  function patch(partial: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...partial }));
  }

  function switchUnit(next: LengthUnit) {
    if (next === draft.unit) return;
    const show = (meters: number | null, text: string) =>
      meters == null ? text : formatLength(convertLength(meters, "m", next));
    patch({
      unit: next,
      widthText: show(draft.widthM, draft.widthText),
      depthText: show(draft.depthM, draft.depthText),
      roadText: show(draft.roadM, draft.roadText),
    });
    setDisplayUnit(next);
  }

  function setLength(field: "width" | "depth" | "road", text: string) {
    const meters = toMeters(text, draft.unit);
    if (field === "width") patch({ widthText: text, widthM: meters });
    if (field === "depth") patch({ depthText: text, depthM: meters });
    if (field === "road") patch({ roadText: text, roadM: meters });
  }

  function startDesigning() {
    if (widthM == null || depthM == null || roadM == null) return;
    const floors = floorsForCount(draft.floorCount);
    setPlotConfig({
      plot: rectanglePlot({
        widthM,
        depthM,
        roadWidthM: roadM,
        facing: draft.facing,
        jurisdictionId: draft.jurisdictionId,
      }),
      buildingUse: draft.buildingUse,
      floors,
      activeFloorId: floors[0]?.id ?? "",
    });
    setDisplayUnit(draft.unit);
    completeWizard();
    useFloorplanStore.temporal.getState().clear();
    router.push("/studio");
  }

  const areaSqM = widthM != null && depthM != null ? widthM * depthM : null;
  const unitLabel = draft.unit === "ft" ? "ft" : "m";

  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="border-b border-border/80 bg-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">WB FloorPlan Studio</p>
            <h1 className="text-lg font-medium tracking-tight">Plot setup</h1>
          </div>
          <Badge variant="secondary">About a minute</Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-4">
          <Section index="1" title="Where and what" description="The authority picks the rule book. The use picks the row inside it.">
            <div className="space-y-2">
              <Label htmlFor="jurisdiction">Jurisdiction</Label>
              <Select
                items={JURISDICTION_ITEMS}
                value={draft.jurisdictionId}
                onValueChange={(value) => {
                  if (value) patch({ jurisdictionId: value });
                }}
              >
                <SelectTrigger id="jurisdiction" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JURISDICTIONS.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.label}
                      <span className="text-muted-foreground">{item.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Building type">
              {USES.map((use) => {
                const Icon = use.icon;
                const selected = draft.buildingUse === use.id;
                return (
                  <button
                    key={use.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => patch({ buildingUse: use.id })}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors",
                      selected
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0" />
                    <span>
                      <span className="block text-sm font-medium">{use.title}</span>
                      <span className={cn("block text-xs", selected ? "text-background/70" : "text-muted-foreground")}>
                        {use.detail}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section index="2" title="Plot size" description="Width runs east–west. Depth runs north–south. Area is their product.">
            <div className="flex items-center justify-between gap-3">
              <Label>Input unit</Label>
              <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="Length unit">
                {(["ft", "m"] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={draft.unit === unit}
                    onClick={() => switchUnit(unit)}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm",
                      draft.unit === unit ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {unit === "ft" ? "Feet" : "Meters"}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                id="width"
                label={`Width (${unitLabel})`}
                value={draft.widthText}
                invalid={widthM == null}
                onChange={(value) => setLength("width", value)}
              />
              <Field
                id="depth"
                label={`Depth (${unitLabel})`}
                value={draft.depthText}
                invalid={depthM == null}
                onChange={(value) => setLength("depth", value)}
              />
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/70 p-3">
              <AreaStat label="Sq. ft." value={areaSqM == null ? "—" : formatAreaSqFt(areaSqM)} />
              <AreaStat label="Sq. m." value={areaSqM == null ? "—" : formatAreaSqM(areaSqM)} />
              <AreaStat label="Katha" value={areaSqM == null ? "—" : formatKathaChhatak(areaSqM)} />
            </div>
          </Section>

          <Section index="3" title="Road" description="Setbacks are measured from the edge that faces the road.">
            <Field
              id="road"
              label={`Road width (${unitLabel})`}
              value={draft.roadText}
              invalid={roadM == null}
              onChange={(value) => setLength("road", value)}
            />
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Road-facing side">
              {FACINGS.map((facing) => {
                const selected = draft.facing === facing;
                return (
                  <button
                    key={facing}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => patch({ facing })}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-sm capitalize",
                      selected ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    {facing}
                  </button>
                );
              })}
            </div>
            <PlotPreview
              widthM={widthM ?? 0}
              depthM={depthM ?? 0}
              facing={draft.facing}
              setbacks={compliance?.setbacks ?? null}
            />
            <p className="text-xs text-muted-foreground">
              Sand is the open space. The white rectangle is what the setbacks leave to build on.
            </p>
          </Section>

          <Section
            index="4"
            title="Floors"
            description={`Each floor is taken as ${FLOOR_TO_FLOOR_M} m high so the open-space band can be chosen now.`}
          >
            <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Number of floors">
              {FLOOR_OPTIONS.map((count) => {
                const selected = draft.floorCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => patch({ floorCount: count })}
                    className={cn(
                      "rounded-lg border px-2 py-3 text-sm font-medium",
                      selected ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    {floorLabel(count)}
                  </button>
                );
              })}
            </div>
          </Section>
        </div>

        <Summary
          draft={draft}
          areaSqM={areaSqM}
          compliance={compliance}
          ready={ready}
          onStart={startDesigning}
        />
      </main>
    </div>
  );
}

function Section({
  index,
  title,
  description,
  children,
}: {
  index: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <span className="mr-2 text-muted-foreground">{index}</span>
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function Field({
  id,
  label,
  value,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        value={value}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function AreaStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-sm font-medium">{value}</p>
    </div>
  );
}

function Summary({
  draft,
  areaSqM,
  compliance,
  ready,
  onStart,
}: {
  draft: Draft;
  areaSqM: number | null;
  compliance: PlotComplianceEvaluation | null;
  ready: boolean;
  onStart: () => void;
}) {
  const jurisdiction = JURISDICTIONS.find((item) => item.id === draft.jurisdictionId);
  return (
    <Card className="lg:sticky lg:top-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Ruler className="size-4" />
          Regulatory summary
        </CardTitle>
        <CardDescription>
          {jurisdiction?.label} · {floorLabel(draft.floorCount)} · {draft.facing} road
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4" aria-live="polite">
        {compliance == null || areaSqM == null ? (
          <p className="text-sm text-muted-foreground">Enter width, depth, and road width to calculate the limits.</p>
        ) : (
          <>
            <dl className="space-y-3 text-sm">
              <SetbackRows setbacks={compliance.setbacks} unit={draft.unit} />
              <Row label="Max ground coverage" value={`${formatLength(compliance.maxGroundCoveragePct)}%`} />
              <Row
                label="Max footprint"
                value={`${formatAreaSqM(compliance.maxGroundFootprintSqm)} sq m`}
              />
              <Row label="Max FAR" value={formatLength(compliance.maxFar)} />
              <Row
                label="Max built-up"
                value={`${formatAreaSqM(compliance.maxBuiltUpAreaSqm)} sq m · ${formatAreaSqFt(compliance.maxBuiltUpAreaSqm)} sq ft`}
              />
            </dl>
            <WarningList warnings={compliance.warnings} />
          </>
        )}
        <Button type="button" className="w-full" size="lg" disabled={!ready} onClick={onStart}>
          Start Designing
        </Button>
      </CardContent>
    </Card>
  );
}

function SetbackRows({
  setbacks,
  unit,
}: {
  setbacks: PlotComplianceEvaluation["setbacks"];
  unit: LengthUnit;
}) {
  const rows = [
    ["Front", setbacks.front],
    ["Rear", setbacks.rear],
    ["Side 1", setbacks.side1],
    ["Side 2", setbacks.side2],
  ] as const;
  return (
    <>
      {rows.map(([label, meters]) => (
        <Row key={label} label={`${label} setback`} value={formatSetback(meters, unit)} />
      ))}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function WarningList({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) {
    return <p className="text-sm text-muted-foreground">No compliance warnings for this plot.</p>;
  }
  return (
    <ul className="space-y-2">
      {warnings.map((warning) => (
        <li key={warning} className="flex gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{warning}</span>
        </li>
      ))}
    </ul>
  );
}

function formatSetback(meters: number, unit: LengthUnit): string {
  const shown = formatLength(convertLength(meters, "m", unit));
  const suffix = unit === "ft" ? "ft" : "m";
  if (unit === "m") return `${shown} m`;
  return `${shown} ${suffix} (${formatLength(meters)} m)`;
}
