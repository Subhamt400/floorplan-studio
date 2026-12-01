"use client";

import { useEffect, useRef } from "react";
import { motion, useScroll, useTransform, useInView } from "framer-motion";
import Link from "next/link";
import {
  ArrowRight,
  FileText,
  Home,
  Maximize2,
  Minimize2,
  Ruler,
  Scale,
  Settings,
  ShieldCheck,
  Layers,
  Download,
  MapPin,
  Building2,
  Grid,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { OpenSavedProjectButton } from "@/components/projects/OpenSavedProjectButton";
import { BlueprintPreview } from "@/components/landing/BlueprintPreview";

/** === Helper Components === */

function SectionWrapper({ children, className = "", id }: { children: React.ReactNode; className?: string; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });
  return (
    <section ref={ref} id={id} className={cn("relative", className)}>
      {isInView && <motion.div initial="hidden" animate="visible" transition={{ duration: 0.6 }}>{children}</motion.div>}
      {!isInView && <div style={{ visibility: "hidden" }}>{children}</div>}
    </section>
  );
}

function ScrollReveal({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity: 0, y: 30 }}
      animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 30 }}
      transition={{ duration: 0.6, delay, ease: [0.25, 0.46, 0.45, 0.94] }}
    >
      {children}
    </motion.div>
  );
}

function BlueprintGrid({ className = "" }: { className?: string }) {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 2000], [0, -100]);
  return (
    <motion.div
      className={cn(
        "absolute inset-0 overflow-hidden pointer-events-none",
        "bg-[linear-gradient(to_right,rgba(148,163,184,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.03)_1px,transparent_1px)]",
        "bg-[size:24px_24px]",
        className
      )}
      style={{ y }}
    />
  );
}

function AnimatedLine({ className = "", delay = 0, vertical = false }: { className?: string; delay?: number; vertical?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });
  return (
    <motion.div
      ref={ref}
      className={cn(
        "bg-gradient-to-r from-blue-500/60 via-cyan-400/40 to-transparent",
        vertical ? "w-[1px] h-16" : "h-[1px] w-16",
        className
      )}
      initial={{ scaleX: 0, scaleY: 0 }}
      animate={isInView ? { scaleX: 1, scaleY: 1 } : { scaleX: 0, scaleY: 0 }}
      transition={{ duration: 0.8, delay, ease: "easeOut" }}
    />
  );
}

function FloatingPill({
  icon: Icon,
  label,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  className?: string;
}) {
  return (
    <motion.div
      className={cn(
        "flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-sm",
        className
      )}
      initial={{ opacity: 0, y: 10, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
    >
      <Icon className="size-3.5 text-cyan-400/80" />
      <span>{label}</span>
    </motion.div>
  );
}

function FeatureCard({
  icon: Icon,
  title,
  description,
  delay = 0,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  delay?: number;
}) {
  return (
    <ScrollReveal delay={delay} className="group relative rounded-2xl border border-white/10 bg-white/5 p-6 transition-all hover:border-cyan-500/30 hover:bg-white/7.5">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-400">
        <Icon className="size-5" />
      </div>
      <h3 className="mb-2 text-lg font-semibold tracking-tight text-white">{title}</h3>
      <p className="text-sm text-white/60 leading-relaxed">{description}</p>
      <motion.div
        className="mt-4 h-[1px] w-full bg-gradient-to-r from-cyan-500/30 to-transparent"
        initial={{ scaleX: 0 }}
        whileHover={{ scaleX: 1 }}
        transition={{ duration: 0.3 }}
      />
    </ScrollReveal>
  );
}

/** Blueprint Preview is now imported from @/components/landing/BlueprintPreview */

/** === Scroll-Linked Layers Section === */

function ScrollLayersShowcase() {
  const { scrollY } = useScroll();
  const scrollYProgress = useTransform(scrollY, [0, 3000], [0, 1]);

  // Layer positions that animate in
  const layer1Y = useTransform(scrollY, [0, 800], [100, 0]);
  const layer1Opacity = useTransform(scrollY, [0, 800], [0, 1]);
  const layer2Y = useTransform(scrollY, [600, 1400], [100, 0]);
  const layer2Opacity = useTransform(scrollY, [600, 1400], [0, 1]);
  const layer3Y = useTransform(scrollY, [1200, 2000], [100, 0]);
  const layer3Opacity = useTransform(scrollY, [1200, 2000], [0, 1]);
  const layer4Y = useTransform(scrollY, [1800, 2600], [100, 0]);
  const layer4Opacity = useTransform(scrollY, [1800, 2600], [0, 1]);

  return (
    <section className="relative min-h-[120vh] w-full overflow-hidden">
      <BlueprintGrid className="opacity-30" />

      {/* Progress indicator */}
      <motion.div
        className="fixed top-0 left-0 z-50 h-1 w-full bg-gradient-to-r from-cyan-500 via-emerald-500 to-purple-500"
        style={{ scaleX: scrollYProgress }}
      />

      {/* Layer 1: Plot Boundary & Unit Conversion */}
      <motion.div
        className="absolute left-1/2 top-[15%] -translate-x-1/2 w-full max-w-4xl px-4"
        style={{ y: layer1Y, opacity: layer1Opacity }}
      >
        <ScrollReveal delay={0.1} className="text-center">
          <div className="mb-4 flex items-center justify-center gap-2 text-cyan-400">
            <Ruler className="size-5" />
            <span className="text-xs font-medium tracking-widest uppercase">Layer 1</span>
          </div>
          <h2 className="mb-6 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Plot Boundary & West Bengal Units
          </h2>
        </ScrollReveal>

        <div className="grid gap-4 md:grid-cols-3">
          <ScrollReveal delay={0.2} className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
            <MapPin className="mx-auto mb-3 size-8 text-cyan-400" />
            <h3 className="mb-2 text-lg font-semibold text-white">Plot Dimensions</h3>
            <p className="text-sm text-white/60">30 ft × 40 ft rectangle aligned to cardinal directions</p>
            <div className="mt-4 flex items-center justify-center gap-4 text-xs font-mono text-white/70">
              <span>122.4 sq m</span>
              <span className="text-cyan-400">≈ 1.83 Katha</span>
              <span>29.4 Chhatak</span>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.3} className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
            <Home className="mx-auto mb-3 size-8 text-emerald-400" />
            <h3 className="mb-2 text-lg font-semibold text-white">Unit Conversion</h3>
            <p className="text-sm text-white/60">Live conversion between all WB units</p>
            <div className="mt-4 space-y-2 text-xs font-mono text-white/70">
              <div className="flex justify-between"><span>1 Katha</span><span className="text-cyan-400">= 720 sq ft = 66.8902 sq m</span></div>
              <div className="flex justify-between"><span>1 Chhatak</span><span className="text-emerald-400">= 45 sq ft = 4.1806 sq m</span></div>
              <div className="flex justify-between"><span>1 sq ft</span><span className="text-amber-400">= 0.092903 sq m</span></div>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.4} className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
            <Settings className="mx-auto mb-3 size-8 text-amber-400" />
            <h3 className="mb-2 text-lg font-semibold text-white">Road & Orientation</h3>
            <p className="text-sm text-white/60">Road-facing side determines setback allocation</p>
            <div className="mt-4 flex items-center justify-center gap-3">
              <motion.div
                className="flex h-16 w-16 items-center justify-center rounded-xl bg-white/5 border border-white/10"
                animate={{ rotate: [0, 0, 90, 90, 180, 180, 270, 270, 360] }}
                transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
              >
                <motion.div className="relative h-8 w-8">
                  <div className="absolute inset-0 rounded border border-white/20" />
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 h-2 w-12 -translate-y-1/2 rounded bg-blue-500/50" />
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[6px] font-mono text-blue-400">ROAD</div>
                </motion.div>
              </motion.div>
            </div>
          </ScrollReveal>
        </div>
      </motion.div>

      {/* Layer 2: Setbacks & FAR Envelope */}
      <motion.div
        className="absolute left-1/2 top-[40%] -translate-x-1/2 w-full max-w-4xl px-4"
        style={{ y: layer2Y, opacity: layer2Opacity }}
      >
        <ScrollReveal delay={0.1} className="text-center">
          <div className="mb-4 flex items-center justify-center gap-2 text-emerald-400">
            <ShieldCheck className="size-5" />
            <span className="text-xs font-medium tracking-widest uppercase">Layer 2</span>
          </div>
          <h2 className="mb-6 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Mandatory Setbacks & FAR Envelope
          </h2>
        </ScrollReveal>

        <div className="relative aspect-[4/3] max-w-2xl mx-auto">
          <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
            <defs>
              <pattern id="setbackHatch" patternUnits="userSpaceOnUse" width="10" height="10">
                <path d="M0 10 L10 0" stroke="rgba(239,68,68,0.15)" strokeWidth="0.5" />
              </pattern>
              <pattern id="farHatch" patternUnits="userSpaceOnUse" width="8" height="8">
                <circle cx="4" cy="4" r="1" fill="rgba(59,130,246,0.1)" />
              </pattern>
            </defs>

            {/* Plot */}
            <rect x="20" y="20" width="360" height="260" rx="4" fill="rgba(15,23,42,0.4)" stroke="rgba(148,163,184,0.3)" strokeWidth="1.5" />

            {/* Road South */}
            <rect x="20" y="280" width="360" height="14" rx="2" fill="rgba(59,130,246,0.15)" stroke="rgba(59,130,246,0.3)" strokeWidth="1" />

            {/* Front setback */}
            <rect x="20" y="230" width="360" height="50" fill="url(#setbackHatch)" />
            <text x="200" y="222" textAnchor="middle" fill="rgba(239,68,68,0.8)" fontSize="8" fontFamily="monospace" fontWeight="500">FRONT SETBACK (Road side) — 4.5m</text>

            {/* Rear setback */}
            <rect x="20" y="20" width="360" height="30" fill="url(#setbackHatch)" fillOpacity="0.5" />
            <text x="200" y="58" textAnchor="middle" fill="rgba(239,68,68,0.6)" fontSize="8" fontFamily="monospace" fontWeight="500">REAR SETBACK — 3.0m</text>

            {/* Side setbacks */}
            <rect x="20" y="50" width="25" height="180" fill="url(#setbackHatch)" fillOpacity="0.5" />
            <rect x="355" y="50" width="25" height="180" fill="url(#setbackHatch)" fillOpacity="0.5" />
            <text x="12" y="140" textAnchor="middle" transform="rotate(-90 12,140)" fill="rgba(239,68,68,0.5)" fontSize="7" fontFamily="monospace">SIDE 1 — 2.5m</text>
            <text x="388" y="140" textAnchor="middle" transform="rotate(90 388,140)" fill="rgba(239,68,68,0.5)" fontSize="7" fontFamily="monospace">SIDE 2 — 2.5m</text>

            {/* Buildable Envelope */}
            <rect
              x="45"
              y="50"
              width="310"
              height="180"
              fill="url(#farHatch)"
              stroke="rgba(34,197,94,0.9)"
              strokeWidth="2.5"
              strokeDasharray="10,5"
            />

            {/* FAR calculation note */}
            <g transform="translate(200, 140)">
              <circle r="50" fill="rgba(34,197,94,0.1)" stroke="rgba(34,197,94,0.3)" strokeWidth="1" strokeDasharray="4,4" />
              <text x="0" y="-8" textAnchor="middle" fill="rgba(34,197,94,0.9)" fontSize="10" fontFamily="monospace" fontWeight="600">FAR 2.25</text>
              <text x="0" y="6" textAnchor="middle" fill="rgba(148,163,184,0.7)" fontSize="8" fontFamily="monospace">Max Built-up: 275 sq m</text>
              <text x="0" y="20" textAnchor="middle" fill="rgba(148,163,184,0.7)" fontSize="8" fontFamily="monospace">(122.4 × 2.25)</text>
            </g>

            {/* Ground Coverage */}
            <g transform="translate(200, 260)">
              <rect x="-40" y="-10" width="80" height="20" rx="3" fill="rgba(250,204,21,0.15)" stroke="rgba(250,204,21,0.4)" strokeWidth="1" />
              <text x="0" y="3" textAnchor="middle" fill="rgba(250,204,21,0.9)" fontSize="8" fontFamily="monospace" fontWeight="600">Coverage 45%</text>
              <text x="0" y="18" textAnchor="middle" fill="rgba(148,163,184,0.6)" fontSize="7" fontFamily="monospace">Max footprint: 55 sq m</text>
            </g>
          </svg>
        </div>

        <ScrollReveal delay={0.5} className="mt-8 grid gap-4 text-center md:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="text-2xl font-bold text-emerald-400 tabular-nums">4.5m</div>
            <div className="text-xs text-white/50">Front Setback</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="text-2xl font-bold text-emerald-400 tabular-nums">3.0m</div>
            <div className="text-xs text-white/50">Rear Setback</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="text-2xl font-bold text-emerald-400 tabular-nums">2.5m</div>
            <div className="text-xs text-white/50">Side Setbacks</div>
          </div>
        </ScrollReveal>
      </motion.div>

      {/* Layer 3: Rooms, Walls & Doors */}
      <motion.div
        className="absolute left-1/2 top-[65%] -translate-x-1/2 w-full max-w-4xl px-4"
        style={{ y: layer3Y, opacity: layer3Opacity }}
      >
        <ScrollReveal delay={0.1} className="text-center">
          <div className="mb-4 flex items-center justify-center gap-2 text-amber-400">
            <Layers className="size-5" />
            <span className="text-xs font-medium tracking-widest uppercase">Layer 3</span>
          </div>
          <h2 className="mb-6 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Rooms, Walls & Architectural Openings
          </h2>
        </ScrollReveal>

        <div className="relative aspect-[4/3] max-w-2xl mx-auto">
          <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
            {/* Buildable envelope */}
            <rect x="45" y="50" width="310" height="180" fill="rgba(34,197,94,0.03)" stroke="rgba(34,197,94,0.4)" strokeWidth="2" strokeDasharray="8,4" />

            {/* External walls (250mm) - thick dark */}
            <rect x="55" y="60" width="290" height="160" fill="none" stroke="rgba(15,23,42,0.9)" strokeWidth="4" rx="1" />

            {/* Internal partitions (125mm) - thinner */}
            <line x1="195" y1="60" x2="195" y2="220" stroke="rgba(15,23,42,0.5)" strokeWidth="2" />
            <line x1="55" y1="140" x2="345" y2="140" stroke="rgba(15,23,42,0.5)" strokeWidth="2" />

            {/* Room labels */}
            <text x="125" y="110" textAnchor="middle" fill="rgba(15,23,42,0.6)" fontSize="10" fontFamily="monospace" fontWeight="600">LIVING</text>
            <text x="275" y="110" textAnchor="middle" fill="rgba(15,23,42,0.6)" fontSize="10" fontFamily="monospace" fontWeight="600">MASTER BD</text>
            <text x="125" y="190" textAnchor="middle" fill="rgba(15,23,42,0.6)" fontSize="9" fontFamily="monospace" fontWeight="600">KITCHEN</text>
            <text x="275" y="190" textAnchor="middle" fill="rgba(15,23,42,0.6)" fontSize="9" fontFamily="monospace" fontWeight="600">BED 2</text>

            {/* Door swing arcs */}
            <path d="M125 220 A20 20 0 0 1 145 220" stroke="rgba(250,204,21,0.7)" strokeWidth="1.5" fill="none" />
            <path d="M265 220 A20 20 0 0 0 245 220" stroke="rgba(59,130,246,0.7)" strokeWidth="1.5" fill="none" />
            <path d="M55 110 A15 15 0 0 1 55 90" stroke="rgba(249,115,22,0.7)" strokeWidth="1.5" fill="none" />
            <path d="M345 110 A15 15 0 0 0 345 90" stroke="rgba(6,182,212,0.7)" strokeWidth="1.5" fill="none" />

            {/* Window symbols */}
            <g stroke="rgba(139,92,246,0.7)" strokeWidth="1.5">
              <line x1="85" y1="60" x2="115" y2="60" />
              <line x1="85" y1="57" x2="85" y2="63" />
              <line x1="100" y1="57" x2="100" y2="63" />
              <line x1="115" y1="57" x2="115" y2="63" />

              <line x1="235" y1="60" x2="265" y2="60" />
              <line x1="235" y1="57" x2="235" y2="63" />
              <line x1="250" y1="57" x2="250" y2="63" />
              <line x1="265" y1="57" x2="265" y2="63" />

              <line x1="285" y1="220" x2="315" y2="220" />
              <line x1="285" y1="217" x2="285" y2="223" />
              <line x1="300" y1="217" x2="300" y2="223" />
              <line x1="315" y1="217" x2="315" y2="223" />
            </g>

            {/* Wall thickness legend */}
            <g transform="translate(50, 260)">
              <rect x="0" y="0" width="4" height="12" fill="rgba(15,23,42,0.9)" />
              <text x="10" y="9" fill="rgba(148,163,184,0.8)" fontSize="8" fontFamily="monospace">External Wall — 250mm</text>
              <rect x="160" y="0" width="2" height="12" fill="rgba(15,23,42,0.5)" />
              <text x="170" y="9" fill="rgba(148,163,184,0.8)" fontSize="8" fontFamily="monospace">Internal Partition — 125mm</text>
            </g>
          </svg>
        </div>

        <ScrollReveal delay={0.5} className="mt-8 grid gap-4 md:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
            <div className="mb-2 flex h-4 w-4 items-center justify-center rounded border-4 border-slate-900" />
            <div className="text-sm font-medium text-white">250mm External</div>
            <div className="text-xs text-white/50">Solid architectural fill</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
            <div className="mb-2 flex h-4 w-4 items-center justify-center rounded border-2 border-slate-500" />
            <div className="text-sm font-medium text-white">125mm Partition</div>
            <div className="text-xs text-white/50">Lighter fill</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
            <div className="mb-2 flex h-4 w-4 items-center justify-center">
              <svg width="24" height="12" viewBox="0 0 24 12">
                <path d="M0 10 A10 10 0 0 1 20 10" stroke="currentColor" strokeWidth="2" fill="none" />
              </svg>
            </div>
            <div className="text-sm font-medium text-white">Door Swing Arc</div>
            <div className="text-xs text-white/50">90° quarter-circle</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
            <div className="mb-2 flex h-4 w-4 items-center justify-center text-purple-400">
              <svg width="24" height="12" viewBox="0 0 24 12">
                <line x1="2" y1="2" x2="22" y2="2" stroke="currentColor" strokeWidth="1.5" />
                <line x1="2" y1="10" x2="22" y2="10" stroke="currentColor" strokeWidth="1.5" />
                <line x1="6" y1="2" x2="6" y2="10" stroke="currentColor" strokeWidth="1.5" />
                <line x1="12" y1="2" x2="12" y2="10" stroke="currentColor" strokeWidth="1.5" />
                <line x1="18" y1="2" x2="18" y2="10" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </div>
            <div className="text-sm font-medium text-white">Window Sill</div>
            <div className="text-xs text-white/50">Triple-line symbol</div>
          </div>
        </ScrollReveal>
      </motion.div>

      {/* Layer 4: RERA & Blueprint Export */}
      <motion.div
        className="absolute left-1/2 top-[90%] -translate-x-1/2 w-full max-w-4xl px-4 pb-20"
        style={{ y: layer4Y, opacity: layer4Opacity }}
      >
        <ScrollReveal delay={0.1} className="text-center">
          <div className="mb-4 flex items-center justify-center gap-2 text-purple-400">
            <FileText className="size-5" />
            <span className="text-xs font-medium tracking-widest uppercase">Layer 4</span>
          </div>
          <h2 className="mb-6 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            WB RERA Carpet Area & Blueprint Export
          </h2>
        </ScrollReveal>

        <div className="grid gap-6 lg:grid-cols-2">
          <ScrollReveal delay={0.2} className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <div className="mb-4 flex items-center gap-2 text-purple-400">
              <Scale className="size-5" />
              <h3 className="text-lg font-semibold text-white">RERA Carpet Area Calculator</h3>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-white/60">Habitable Rooms (excl. ext. walls)</span><span className="font-mono text-white tabular-nums">85.4 sq m</span></div>
              <div className="flex justify-between"><span className="text-white/60">Internal Partitions (0.125m)</span><span className="font-mono text-white tabular-nums">+ 4.2 sq m</span></div>
              <div className="flex justify-between border-t border-white/10 pt-3"><span className="font-medium text-white">RERA Carpet Area</span><span className="font-bold text-purple-400 font-mono tabular-nums">89.6 sq m</span></div>
              <div className="flex justify-between text-xs text-white/50"><span>Exclusive Balcony</span><span className="font-mono">8.5 sq m</span></div>
              <div className="flex justify-between text-xs text-white/50"><span>Built-Up Area</span><span className="font-mono">102.3 sq m</span></div>
              <div className="flex justify-between text-xs text-white/50"><span>Common Area Share</span><span className="font-mono">12.1 sq m</span></div>
            </div>
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300">
              <strong>WB RERA Fee:</strong> ₹10/sq m (residential ≤1000 sq m) → <span className="font-mono tabular-nums">₹1,224</span>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.3} className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <div className="mb-4 flex items-center gap-2 text-cyan-400">
              <Download className="size-5" />
              <h3 className="text-lg font-semibold text-white">A4 Blueprint PDF Export</h3>
            </div>
            <div className="space-y-3 text-sm text-white/70">
              <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> Landscape A4, 300 DPI</div>
              <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> North arrow oriented to road</div>
              <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> Visual scale bar</div>
              <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> Title block: Project, Floor, Jurisdiction, Use, Date</div>
              <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> Compliance summary table</div>
              <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> Room schedule (Name, Dim, Area)</div>
            </div>
            <div className="mt-6 flex gap-3">
              <motion.button
                className="flex-1 rounded-xl bg-cyan-500/20 px-4 py-3 text-sm font-medium text-cyan-400 border border-cyan-500/30 hover:bg-cyan-500/30 transition-colors"
                whileTap={{ scale: 0.98 }}
              >
                Export Blueprint PDF
              </motion.button>
              <motion.button
                className="flex-1 rounded-xl bg-white/5 px-4 py-3 text-sm font-medium text-white/70 border border-white/10 hover:bg-white/10 transition-colors"
                whileTap={{ scale: 0.98 }}
              >
                Export Disclosure CSV
              </motion.button>
            </div>
          </ScrollReveal>
        </div>
      </motion.div>
    </section>
  );
}

/** === Feature Bento Grid === */

function FeatureBentoGrid() {
  return (
    <SectionWrapper id="features" className="py-24 px-4">
      <BlueprintGrid className="opacity-20" />
      <div className="relative max-w-7xl mx-auto">
        <ScrollReveal className="text-center mb-16">
          <div className="mb-4 flex items-center justify-center gap-2 text-cyan-400">
            <Grid className="size-5" />
            <span className="text-xs font-medium tracking-widest uppercase">Capabilities</span>
          </div>
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Everything You Need for Sanction-Ready Plans
          </h2>
          <p className="mt-4 max-w-2xl mx-auto text-lg text-white/60">
            From plot setup to RERA disclosure — one integrated workflow for West Bengal municipal compliance.
          </p>
        </ScrollReveal>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <FeatureCard
            icon={ShieldCheck}
            title="WB Municipal & KMC Rules Engine"
            description="Real-time setback, FAR, and ground coverage lookup for KMC, HMC, and WB Municipal Rules 2007 based on road width, plot size, and building use."
            delay={0.1}
          />
          <FeatureCard
            icon={Ruler}
            title="Real-Time Setback Breach Detection"
            description="Live compliance pills show violations as you draw. Rooms outside the legal envelope glow red. Setback zones shaded on canvas."
            delay={0.2}
          />
          <FeatureCard
            icon={Scale}
            title="Phase 2 WB RERA Carpet Area"
            description="Per-unit RERA carpet area with internal partition allowance, exclusive balcony/terrace, built-up area, and common area share. Fee calculator included."
            delay={0.3}
          />
          <FeatureCard
            icon={Download}
            title="One-Click A4 Blueprint PDF"
            description="Architectural blueprint with north arrow, scale bar, title block, compliance summary table, and room schedule — ready for sanction submission."
            delay={0.4}
          />
          <FeatureCard
            icon={Layers}
            title="Architectural Wall Rendering"
            description="250mm external walls and 125mm internal partitions with proper hatching. Auto-detection of wall type from building footprint."
            delay={0.5}
          />
          <FeatureCard
            icon={Home}
            title="Doors & Windows System"
            description="Snap-to-wall placement with architectural symbols: door swing arcs, window triple-line sills. Adjustable width, position, and swing direction."
            delay={0.6}
          />
          <FeatureCard
            icon={Building2}
            title="Multi-Unit & Space Categories"
            description="Tag rooms as Habitable, Balcony, Terrace, or Common. Assign to units (Flat 1A, Shop 1) for RERA disclosure. Staircase & parking auto-marked common."
            delay={0.7}
          />
          <FeatureCard
            icon={Maximize2}
            title="Figma-Like Canvas Experience"
            description="Smooth pan/zoom, 0.25m grid snap, transformer resize, keyboard shortcuts (Del, Ctrl+Z, Ctrl+S), undo/redo history with zundo."
            delay={0.8}
          />
        </div>
      </div>
    </SectionWrapper>
  );
}

/** === Footer CTA === */

function FooterCTA() {
  return (
    <SectionWrapper className="relative py-24 px-4 overflow-hidden">
      <BlueprintGrid className="opacity-10" />
      <div className="relative max-w-3xl mx-auto text-center">
        <ScrollReveal className="mb-8">
          <div className="mb-4 flex items-center justify-center gap-2 text-cyan-400">
            <ArrowRight className="size-5" />
            <span className="text-xs font-medium tracking-widest uppercase">Ready to begin</span>
          </div>
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Draw the Plot. Then the Plan.
          </h2>
          <p className="mt-4 text-lg text-white/60">
            60 seconds to configure your jurisdiction, plot, and road. Then start designing with live WB compliance.
          </p>
        </ScrollReveal>

        <ScrollReveal delay={0.2} className="flex flex-col items-center gap-3 sm:flex-row">
          <Link
            href="/setup"
            className="group w-full max-w-xs rounded-xl bg-cyan-500 px-6 py-4 text-base font-semibold text-white shadow-lg shadow-cyan-500/25 transition-all hover:bg-cyan-400 hover:shadow-cyan-500/40"
          >
            <span className="flex items-center justify-center gap-2">
              Start New Floor Plan
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
          <OpenSavedProjectButton />
        </ScrollReveal>

        <ScrollReveal delay={0.4} className="mt-12 flex items-center justify-center gap-6 text-xs text-white/40">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" />
            KMC Compliant
          </span>
          <span className="flex items-center gap-1.5">
            <Building2 className="size-3.5" />
            HMC Ready
          </span>
          <span className="flex items-center gap-1.5">
            <FileText className="size-3.5" />
            WB Municipal 2007
          </span>
          <span className="flex items-center gap-1.5">
            <Scale className="size-3.5" />
            WB RERA 2021
          </span>
        </ScrollReveal>
      </div>
    </SectionWrapper>
  );
}

/** === Main Page === */

export default function HomePage() {
  return (
    <main className="relative min-h-screen bg-slate-950 text-white overflow-x-hidden">
      {/* Animated background grid */}
      <div className="fixed inset-0 -z-10 bg-[linear-gradient(to_right,rgba(148,163,184,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.02)_1px,transparent_1px)] bg-[size:40px_40px]" />
      <div className="fixed inset-0 -z-10 bg-gradient-to-b from-slate-950 via-slate-900/50 to-slate-950" />

      {/* Hero Section */}
      <section className="relative min-h-screen flex items-center justify-center px-4 pt-20 pb-16">
        <BlueprintGrid className="opacity-30" />

        <div className="relative w-full max-w-7xl mx-auto">
          <div className="grid gap-12 lg:grid-cols-[1.1fr_0.9fr] items-center">
            {/* Left: Copy */}
            <div className="text-center lg:text-left">
              <motion.div
                className="mb-6 flex items-center justify-center gap-2 lg:justify-start"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
              >
                <motion.span
                  className="rounded-full bg-cyan-500/10 px-3 py-1 text-xs font-medium tracking-widest uppercase text-cyan-400 border border-cyan-500/20"
                  initial={{ scale: 0.9 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.2, type: "spring", stiffness: 300 }}
                >
                  West Bengal FloorPlan Studio
                </motion.span>
              </motion.div>

              <motion.h1
                className="mb-6 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl"
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.1 }}
              >
                Design West Bengal Floor Plans{" "}
                <span className="text-cyan-400">That Actually Get Sanctioned.</span>
              </motion.h1>

              <motion.p
                className="mb-10 max-w-xl text-lg text-white/70 lg:mx-0"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.2 }}
              >
                Configure your plot under KMC, HMC, or WB Municipal Rules 2007.
                Draw rooms with live setback, FAR, and ground coverage feedback.
                Export sanction-ready blueprints and WB RERA disclosures.
              </motion.p>

              <motion.div
                className="flex flex-col items-center gap-3 lg:flex-row lg:items-center lg:justify-start"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.3 }}
              >
                <Link
                  href="/setup"
                  className="group w-full max-w-xs rounded-xl bg-cyan-500 px-6 py-4 text-base font-semibold text-white shadow-lg shadow-cyan-500/25 transition-all hover:bg-cyan-400 hover:shadow-cyan-500/40"
                >
                  <span className="flex items-center justify-center gap-2">
                    Start New Floor Plan
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
                <OpenSavedProjectButton />
              </motion.div>

              <motion.div
                className="mt-12 flex flex-wrap items-center justify-center gap-4 lg:justify-start"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.4 }}
              >
                <FloatingPill icon={ShieldCheck} label="KMC Compliant" />
                <FloatingPill icon={Building2} label="HMC Ready" />
                <FloatingPill icon={FileText} label="WB Municipal 2007" />
                <FloatingPill icon={Scale} label="WB RERA 2021" />
              </motion.div>
            </div>

            {/* Right: Blueprint Preview */}
            <div className="relative">
              <BlueprintPreview />
            </div>
          </div>
        </div>

        {/* Scroll indicator */}
        <motion.div
          className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-white/40"
          animate={{ y: [0, 10, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
        >
          <Minimize2 className="size-6" />
          <span className="text-xs tracking-widest uppercase">Scroll to explore</span>
        </motion.div>
      </section>

      {/* Scroll-Linked Layers Showcase */}
      <ScrollLayersShowcase />

      {/* Feature Bento Grid */}
      <FeatureBentoGrid />

      {/* Footer CTA */}
      <FooterCTA />

      {/* Bottom attribution */}
      <footer className="relative border-t border-white/10 py-8 px-4">
        <BlueprintGrid className="opacity-5" />
        <div className="relative max-w-7xl mx-auto flex flex-col items-center gap-2 text-center text-xs text-white/40">
          <p>WB FloorPlan Studio — Built for West Bengal municipal compliance</p>
          <p className="flex items-center gap-1.5">
            <Ruler className="size-3" />
            Meters internally · Feet, Sq. Ft., Katha, Chhatak in UI
          </p>
        </div>
      </footer>
    </main>
  );
}