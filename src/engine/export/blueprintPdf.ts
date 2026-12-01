/**
 * Landscape A4 blueprint export.
 *
 * The plan image is the live Konva stage. Selection chrome is hidden only
 * for the capture, then restored. The sheet turns that image so the road
 * sits along the bottom of the drawing frame, and the north arrow follows.
 */

import Konva from "konva";
import { jsPDF } from "jspdf";
import { PIXELS_PER_METER } from "@/components/canvas/scale";
import { CHHATAK_PER_KATHA, sqMToChhatak, sqMToSqFt } from "@/engine/geometry/units";

const SELECTION_STROKE = "#2563eb";

export type RoadFacing = "north" | "east" | "south" | "west";

export interface BlueprintRoom {
  name: string;
  widthM: number;
  heightM: number;
}

export interface BlueprintSheet {
  projectName: string;
  floorName: string;
  jurisdiction: string;
  buildingUse: string;
  roadFacing: RoadFacing;
  plotAreaSqM: number;
  setbacks: { front: number; rear: number; side1: number; side2: number };
  usedGroundCoveragePct: number;
  maxGroundCoveragePct: number;
  usedFar: number;
  maxFar: number;
  warnings: readonly string[];
  setbackBreaches: number;
  rooms: readonly BlueprintRoom[];
}

let planStage: Konva.Stage | null = null;

/** The canvas registers the live stage so the HUD can export it. */
export function registerPlanStage(stage: Konva.Stage | null): void {
  planStage = stage;
}

export async function exportBlueprintPdf(sheet: BlueprintSheet): Promise<void> {
  const stage = planStage;
  if (!stage || stage.width() < 20 || stage.height() < 20) {
    throw new Error("The drawing canvas is not ready.");
  }
  const captured = captureStage(stage);
  const oriented = await orientToRoad(captured.dataUrl, sheet.roadFacing);
  const doc = buildBlueprintPdf(sheet, {
    dataUrl: oriented.dataUrl,
    stagePixelsWide: oriented.swapped ? stage.height() : stage.width(),
    stageScale: stage.scaleX(),
  });
  doc.save(fileName(sheet));
}

function captureStage(stage: Konva.Stage): { dataUrl: string } {
  const restore = hideSelectionChrome(stage);
  try {
    stage.draw();
    return { dataUrl: stage.toDataURL({ pixelRatio: 2, mimeType: "image/png" }) };
  } finally {
    restore();
    stage.draw();
  }
}

function hideSelectionChrome(stage: Konva.Stage): () => void {
  const undo: Array<() => void> = [];
  stage.find("Transformer").forEach((node) => {
    const visible = node.visible();
    node.visible(false);
    undo.push(() => node.visible(visible));
  });
  stage.find("Line").forEach((node) => {
    const line = node as Konva.Line;
    if (line.stroke() !== SELECTION_STROKE) return;
    line.stroke("#1c1917");
    undo.push(() => line.stroke(SELECTION_STROKE));
  });
  stage.find("Shape").forEach((node) => {
    const name = node.name();
    if (!name.includes("hover")) return;
    const visible = node.visible();
    node.visible(false);
    undo.push(() => node.visible(visible));
  });
  return () => {
    for (const step of undo) step();
  };
}

/**
 * Quarter-turns counter-clockwise that put the road edge at the bottom.
 * The captured stage is north-up, so a south road is already at the bottom.
 */
function orientToRoad(dataUrl: string, facing: RoadFacing): Promise<{ dataUrl: string; swapped: boolean }> {
  const turns = { south: 0, west: 1, north: 2, east: 3 }[facing];
  if (turns === 0) return Promise.resolve({ dataUrl, swapped: false });
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const swapped = turns % 2 === 1;
      const canvas = document.createElement("canvas");
      canvas.width = swapped ? image.height : image.width;
      canvas.height = swapped ? image.width : image.height;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Could not prepare the plan image."));
        return;
      }
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((turns * Math.PI) / 2);
      context.drawImage(image, -image.width / 2, -image.height / 2);
      resolve({ dataUrl: canvas.toDataURL("image/png"), swapped });
    };
    image.onerror = () => reject(new Error("Could not read the plan image."));
    image.src = dataUrl;
  });
}

interface PlacedImage {
  dataUrl: string;
  /** Stage pixels across the width of the oriented image. */
  stagePixelsWide: number;
  stageScale: number;
}

export function buildBlueprintPdf(sheet: BlueprintSheet, image: PlacedImage): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 7;
  const titleW = 74;
  const bottomH = 68;
  const gap = 3;

  const drawX = margin;
  const drawY = margin;
  const drawW = pageW - margin * 2;
  const drawH = pageH - margin * 2 - bottomH - gap;
  const bottomY = drawY + drawH + gap;
  const titleX = pageW - margin - titleW;
  const tablesW = titleX - gap - margin;
  const complianceW = tablesW * 0.52;
  const roomsX = margin + complianceW + gap;
  const roomsW = tablesW - complianceW - gap;

  drawFrame(doc, sheet, image, drawX, drawY, drawW, drawH);
  drawComplianceTable(doc, sheet, margin, bottomY, complianceW, bottomH);
  drawRoomSchedule(doc, sheet, roomsX, bottomY, roomsW, bottomH);
  drawTitleBlock(doc, sheet, titleX, bottomY, titleW, bottomH);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(margin, margin, pageW - margin * 2, pageH - margin * 2);

  return doc;
}

function drawFrame(doc: jsPDF, sheet: BlueprintSheet, image: PlacedImage, x: number, y: number, w: number, h: number): void {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.setFillColor(250, 250, 250);
  doc.rect(x, y, w, h, "FD");

  const footer = 16;
  const pad = 4;
  const boxX = x + pad;
  const boxY = y + pad;
  const boxW = w - pad * 2;
  const boxH = h - footer - pad;
  const props = doc.getImageProperties(image.dataUrl);
  const fitted = fit(boxW, boxH, props.width, props.height);
  const imageX = boxX + (boxW - fitted.w) / 2;
  const imageY = boxY + (boxH - fitted.h) / 2;
  doc.addImage(image.dataUrl, "PNG", imageX, imageY, fitted.w, fitted.h);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.rect(imageX, imageY, fitted.w, fitted.h);

  const footerY = y + h - footer;
  doc.setDrawColor(226, 232, 240);
  doc.line(x, footerY, x + w, footerY);
  drawNorthArrow(doc, x + 12, footerY + footer / 2, sheet.roadFacing);

  const mmPerMeter = (fitted.w * PIXELS_PER_METER * image.stageScale) / image.stagePixelsWide;
  drawScaleBar(doc, x + w / 2, footerY + footer / 2, mmPerMeter);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Road faces ${sheet.roadFacing}`, x + w - 4, footerY + footer / 2 + 1, { align: "right" });
}

function fit(maxW: number, maxH: number, srcW: number, srcH: number): { w: number; h: number } {
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return { w: srcW * scale, h: srcH * scale };
}

function drawNorthArrow(doc: jsPDF, cx: number, cy: number, facing: RoadFacing): void {
  const direction = {
    south: { x: 0, y: -1 },
    north: { x: 0, y: 1 },
    east: { x: -1, y: 0 },
    west: { x: 1, y: 0 },
  }[facing];
  const length = 5.5;
  const tipX = cx + direction.x * length;
  const tipY = cy + direction.y * length;
  const tailX = cx - direction.x * 1.5;
  const tailY = cy - direction.y * 1.5;
  const sideX = -direction.y;
  const sideY = direction.x;
  doc.setDrawColor(15, 23, 42);
  doc.setFillColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(tailX, tailY, tipX, tipY);
  const head = 2.4;
  doc.triangle(
    tipX,
    tipY,
    tipX - direction.x * head + sideX * 1.25,
    tipY - direction.y * head + sideY * 1.25,
    tipX - direction.x * head - sideX * 1.25,
    tipY - direction.y * head - sideY * 1.25,
    "F",
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text("N", tipX + direction.x * 2.6, tipY + direction.y * 2.6 + 0.8, { align: "center" });
}

function drawScaleBar(doc: jsPDF, cx: number, cy: number, mmPerMeter: number): void {
  const meters = chooseBarMeters(mmPerMeter);
  const width = meters * mmPerMeter;
  const left = cx - width / 2;
  const top = cy - 1.6;
  doc.setLineWidth(0.35);
  for (let index = 0; index < meters; index += 1) {
    doc.setFillColor(index % 2 === 0 ? 15 : 255, index % 2 === 0 ? 23 : 255, index % 2 === 0 ? 42 : 255);
    doc.setDrawColor(15, 23, 42);
    doc.rect(left + index * mmPerMeter, top, mmPerMeter, 2.4, "FD");
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text("0", left, top + 5.4, { align: "center" });
  doc.text(`${meters} m`, left + width, top + 5.4, { align: "center" });
}

function chooseBarMeters(mmPerMeter: number): number {
  if (!(mmPerMeter > 0)) return 1;
  const candidates = [0.5, 1, 2, 5, 10, 20, 50];
  let longestThatFits = candidates[0];
  for (const meters of candidates) {
    const width = meters * mmPerMeter;
    if (width <= 64) longestThatFits = meters;
    if (width >= 16 && width <= 64) return meters;
  }
  return longestThatFits;
}

function drawComplianceTable(doc: jsPDF, sheet: BlueprintSheet, x: number, y: number, w: number, h: number): void {
  const status = sheetStatus(sheet);
  const rows: Array<[string, string]> = [
    ["Plot area", plotAreaLabel(sheet.plotAreaSqM)],
    ["Front setback", metersLabel(sheet.setbacks.front)],
    ["Rear setback", metersLabel(sheet.setbacks.rear)],
    ["Side setbacks", `${metersLabel(sheet.setbacks.side1)} / ${metersLabel(sheet.setbacks.side2)}`],
    ["Ground coverage", `${percentLabel(sheet.usedGroundCoveragePct)} used / ${percentLabel(sheet.maxGroundCoveragePct)} max`],
    ["FAR", `${ratioLabel(sheet.usedFar)} used / ${ratioLabel(sheet.maxFar)} max`],
    ["Status", status.label],
  ];
  const cursor = drawKeyValueTable(doc, "WB compliance summary", rows, x, y, w, status.label === "Pass");
  if (status.detail) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(6.5);
    doc.setTextColor(180, 83, 9);
    const lines = doc.splitTextToSize(status.detail, w - 2);
    doc.text(lines.slice(0, 2), x, Math.min(cursor + 3.2, y + h - 1));
  }
}

function drawRoomSchedule(doc: jsPDF, sheet: BlueprintSheet, x: number, y: number, w: number, h: number): void {
  const headerH = 6;
  doc.setFillColor(15, 23, 42);
  doc.rect(x, y, w, headerH, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Room schedule", x + 2, y + 4.1);

  const columns = [w * 0.42, w * 0.33, w * 0.25];
  const headY = y + headerH;
  doc.setFillColor(241, 245, 249);
  doc.rect(x, headY, w, 5, "F");
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7);
  doc.text("Name", x + 2, headY + 3.5);
  doc.text("W × D (m)", x + columns[0] + 1, headY + 3.5);
  doc.text("Area", x + w - 2, headY + 3.5, { align: "right" });

  const bodyTop = headY + 5;
  const bodyH = h - headerH - 5;
  const rooms = sheet.rooms;
  const rowH = rooms.length === 0 ? 6 : Math.min(5.2, Math.max(3.6, bodyH / rooms.length));
  if (rooms.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("No rooms on this floor", x + 2, bodyTop + 4);
    doc.setDrawColor(226, 232, 240);
    doc.rect(x, y, w, h);
    return;
  }

  const visible = Math.max(1, Math.floor(bodyH / rowH));
  rooms.slice(0, visible).forEach((room, index) => {
    const rowY = bodyTop + index * rowH;
    if (index % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(x, rowY, w, rowH, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(rowH < 4.2 ? 6.5 : 7.5);
    doc.setTextColor(15, 23, 42);
    const name = doc.splitTextToSize(room.name, columns[0] - 3)[0] ?? room.name;
    doc.text(name, x + 2, rowY + rowH * 0.68);
    doc.text(`${metersLabel(room.widthM)} × ${metersLabel(room.heightM)}`, x + columns[0] + 1, rowY + rowH * 0.68);
    doc.text(`${areaLabel(room.widthM * room.heightM)} sq m`, x + w - 2, rowY + rowH * 0.68, { align: "right" });
  });
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.rect(x, y, w, h);
  if (rooms.length > visible) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(`+${rooms.length - visible} more`, x + w - 2, y + h - 1.2, { align: "right" });
  }
}

function drawTitleBlock(doc: jsPDF, sheet: BlueprintSheet, x: number, y: number, w: number, h: number): void {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, w, h, "FD");
  doc.setFillColor(15, 23, 42);
  doc.rect(x, y, w, 8, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Blueprint", x + 2.5, y + 5.3);

  const rows: Array<[string, string]> = [
    ["Project", sheet.projectName.trim() || "Untitled project"],
    ["Floor", sheet.floorName],
    ["Jurisdiction", sheet.jurisdiction],
    ["Building use", sheet.buildingUse],
    ["Date", formatDate(new Date())],
  ];
  const rowH = (h - 8) / rows.length;
  rows.forEach(([label, value], index) => {
    const rowY = y + 8 + index * rowH;
    doc.setDrawColor(226, 232, 240);
    doc.line(x, rowY, x + w, rowY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), x + 2.5, rowY + 3.3);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(value, w - 5);
    doc.text(lines[0] ?? value, x + 2.5, rowY + rowH - 2.2);
  });
}

function drawKeyValueTable(doc: jsPDF, title: string, rows: Array<[string, string]>, x: number, y: number, w: number, pass: boolean): number {
  const headerH = 6;
  doc.setFillColor(15, 23, 42);
  doc.rect(x, y, w, headerH, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(title, x + 2, y + 4.1);

  const rowH = 5.4;
  rows.forEach(([label, value], index) => {
    const rowY = y + headerH + index * rowH;
    const last = index === rows.length - 1;
    if (last) {
      doc.setFillColor(pass ? 236 : 255, pass ? 253 : 247, pass ? 245 : 237);
    } else if (index % 2 === 0) {
      doc.setFillColor(248, 250, 252);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.rect(x, rowY, w, rowH, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(label, x + 2, rowY + 3.6);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(last ? (pass ? 22 : 180) : 15, last ? (pass ? 101 : 83) : 23, last ? (pass ? 52 : 9) : 42);
    const fitted = doc.splitTextToSize(value, w * 0.62);
    doc.text(fitted[0] ?? value, x + w - 2, rowY + 3.6, { align: "right" });
  });
  const bottom = y + headerH + rows.length * rowH;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.rect(x, y, w, bottom - y);
  return bottom;
}

function sheetStatus(sheet: BlueprintSheet): { label: "Pass" | "Warning"; detail: string } {
  const reasons: string[] = [];
  if (sheet.setbackBreaches > 0) {
    reasons.push(`${sheet.setbackBreaches} room${sheet.setbackBreaches === 1 ? "" : "s"} outside the setback envelope`);
  }
  if (sheet.usedGroundCoveragePct > sheet.maxGroundCoveragePct + 0.05) {
    reasons.push("Ground coverage exceeds the maximum");
  }
  if (sheet.usedFar > sheet.maxFar + 0.001) {
    reasons.push("FAR exceeds the maximum");
  }
  for (const warning of sheet.warnings) {
    if (warning.trim()) reasons.push(warning.trim());
  }
  if (reasons.length === 0) return { label: "Pass", detail: "" };
  return { label: "Warning", detail: reasons.join(". ") };
}

function plotAreaLabel(sqM: number): string {
  return `${areaLabel(sqM)} sq m · ${formatNumber(sqMToSqFt(sqM), 2)} sq ft · ${formatKatha(sqM)}`;
}

function formatKatha(sqM: number): string {
  const total = Math.max(0, Math.round(sqMToChhatak(sqM)));
  const katha = Math.floor(total / CHHATAK_PER_KATHA);
  const chhatak = total % CHHATAK_PER_KATHA;
  if (katha === 0) return `${chhatak} Chhatak`;
  if (chhatak === 0) return `${katha} Katha`;
  return `${katha} Katha ${chhatak} Chhatak`;
}

function metersLabel(meters: number): string {
  return formatNumber(meters, 2);
}

function areaLabel(sqM: number): string {
  return formatNumber(sqM, 2);
}

function percentLabel(value: number): string {
  return `${formatNumber(value, 1)}%`;
}

function ratioLabel(value: number): string {
  return formatNumber(value, 2);
}

function formatNumber(value: number, digits: number): string {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fileName(sheet: BlueprintSheet): string {
  const project = slug(sheet.projectName.trim() || "blueprint");
  const floor = slug(sheet.floorName);
  return `${project}-${floor}.pdf`;
}

function slug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "sheet";
}
