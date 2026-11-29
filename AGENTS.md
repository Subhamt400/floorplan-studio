<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Architecture & Rules

WB FloorPlan Studio is a Figma-like 2D floor plan web app for West Bengal, India. Phase 1 covers municipal building compliance for KMC, HMC, and the WB Municipal Rules 2007. Phase 2 adds WB RERA compliance. Follow these rules on every change.

### Stack

- Next.js App Router, TypeScript, Tailwind CSS, and shadcn/ui.
- Canvas rendering uses `react-konva`. Add `'use client'` only on canvas components and other components that must run in the browser. Keep server components as the default elsewhere.
- Application state and undo/redo use `zustand` with `zundo`.

### Decoupled Engine

All West Bengal regulatory rules (setbacks, FAR, ground coverage) and geometry math live in `src/engine/` as pure TypeScript plus JSON schemas.

- Do not hardcode regulatory constants, formulas, or geometry math inside UI components.
- UI components call the engine; they do not reimplement it.
- Keep `src/engine/` free of React, Konva, and other UI dependencies so rules stay testable and reusable.

### Units

Internal geometry math uses meters as the single source of truth.

- Store lengths, coordinates, thicknesses, and computed areas in meters (or square meters) inside the engine and application state.
- UI layers convert to and from square feet, meters, and West Bengal Katha/Chhatak for display and input only.
- Conversion constants: 1 Katha = 720 sq. ft. = 66.8902 sq. m. Derive Chhatak from Katha in the same conversion layer; do not introduce a second internal unit.

### Phase 2 RERA Readiness

Model walls so RERA Carpet Area can be computed later without a data migration.

- Every wall is either `external` or `internal_partition`.
- Every wall stores an explicit thickness.
- Do not collapse wall kind or thickness into a visual-only property. Both must exist on the wall model the engine uses for area calculations.
