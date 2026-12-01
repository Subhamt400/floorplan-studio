"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import { ShieldCheck, Scale, Layers, FileText } from "lucide-react";

export function BlueprintPreview() {
  const { scrollY } = useScroll();
  const rotate = useTransform(scrollY, [0, 3000], [0, 5]);
  const floatY = useTransform(scrollY, [0, 3000], [0, -30]);
  const pulse = useTransform(scrollY, [0, 1000], [1, 1.05]);

  return (
    <div className="relative w-full aspect-[4/3] max-w-xl mx-auto" style={{ transformOrigin: "center center" }}>
      <motion.div
        style={{ rotate, y: floatY, scale: pulse }}
        className="relative"
      >
        {/* Grid background */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(34,197,94,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(34,197,94,0.08)_1px,transparent_1px)] bg-[size:20px_20px] rounded-xl" />

        {/* Plot Boundary SVG */}
        <BlueprintSvg />

        {/* Floating compliance pills - outside SVG */}
        <div className="absolute top-4 right-4 flex flex-col gap-1.5 pointer-events-none">
          <motion.div
            className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-400 pointer-events-auto"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 1.0, duration: 0.5 }}
          >
            <ShieldCheck className="size-3" />
            KMC Compliant
          </motion.div>
          <motion.div
            className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-400 pointer-events-auto"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 1.1, duration: 0.5 }}
          >
            <Scale className="size-3" />
            FAR: 2.25
          </motion.div>
          <motion.div
            className="flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-400 pointer-events-auto"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 1.2, duration: 0.5 }}
          >
            <Layers className="size-3" />
            Coverage: 45%
          </motion.div>
          <motion.div
            className="flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs font-medium text-purple-400 pointer-events-auto"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 1.3, duration: 0.5 }}
          >
            <FileText className="size-3" />
            WB RERA Ready
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}

function BlueprintSvg() {
  return (
    <svg viewBox="0 0 400 300" className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id="hatchSetback" patternUnits="userSpaceOnUse" width="8" height="8">
          <path d="M0 8 L8 0" stroke="rgba(239,68,68,0.25)" strokeWidth="0.5" />
        </pattern>
        <pattern id="hatchBuildable" patternUnits="userSpaceOnUse" width="6" height="6">
          <path d="M0 6 L6 0" stroke="rgba(34,197,94,0.15)" strokeWidth="0.4" />
        </pattern>
      </defs>

      {/* Outer plot boundary */}
      <rect x="30" y="30" width="340" height="240" rx="4" fill="rgba(15,23,42,0.6)" stroke="rgba(148,163,184,0.4)" strokeWidth="2" />

      {/* Road indicator - South */}
      <rect x="30" y="270" width="340" height="12" rx="2" fill="rgba(59,130,246,0.2)" stroke="rgba(59,130,246,0.4)" strokeWidth="1" />
      <text x="200" y="279" textAnchor="middle" fill="rgba(59,130,246,0.8)" fontSize="9" fontFamily="monospace" fontWeight="500">
        ROAD (12m)
      </text>

      {/* Front setback (South) */}
      <rect x="30" y="230" width="340" height="40" fill="url(#hatchSetback)" fillOpacity="0.6" />
      <text x="200" y="222" textAnchor="middle" fill="rgba(239,68,68,0.9)" fontSize="8" fontFamily="monospace" fontWeight="500">
        FRONT SETBACK 4.5m
      </text>

      {/* Rear setback (North) */}
      <rect x="30" y="30" width="340" height="25" fill="url(#hatchSetback)" fillOpacity="0.4" />
      <text x="200" y="62" textAnchor="middle" fill="rgba(239,68,68,0.7)" fontSize="8" fontFamily="monospace" fontWeight="500">
        REAR SETBACK 3.0m
      </text>

      {/* Side setbacks */}
      <rect x="30" y="55" width="25" height="175" fill="url(#hatchSetback)" fillOpacity="0.4" />
      <rect x="345" y="55" width="25" height="175" fill="url(#hatchSetback)" fillOpacity="0.4" />

      {/* Buildable envelope - dashed green border */}
      <rect
        x="55"
        y="55"
        width="290"
        height="175"
        fill="url(#hatchBuildable)"
        stroke="rgba(34,197,94,0.8)"
        strokeWidth="2"
        strokeDasharray="8,4"
        strokeDashoffset="0"
      />

      {/* Rooms assembling */}
      <g className="room-blocks">
        {/* Living Room */}
        <motion.rect
          x="55"
          y="55"
          width="140"
          height="110"
          rx="2"
          fill="rgba(250,204,21,0.2)"
          stroke="rgba(250,204,21,0.8)"
          strokeWidth="1.5"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.4, ease: "easeOut" }}
        />
        <motion.text
          x="125"
          y="110"
          textAnchor="middle"
          fill="rgba(250,204,21,0.9)"
          fontSize="9"
          fontFamily="monospace"
          fontWeight="600"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
        >
          LIVING
        </motion.text>
        <motion.text
          x="125"
          y="122"
          textAnchor="middle"
          fill="rgba(250,204,21,0.6)"
          fontSize="7"
          fontFamily="monospace"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
        >
          4.5 × 5.0 m
        </motion.text>

        {/* Master Bedroom */}
        <motion.rect
          x="205"
          y="55"
          width="140"
          height="110"
          rx="2"
          fill="rgba(59,130,246,0.15)"
          stroke="rgba(59,130,246,0.7)"
          strokeWidth="1.5"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.5, ease: "easeOut" }}
        />
        <motion.text
          x="275"
          y="110"
          textAnchor="middle"
          fill="rgba(59,130,246,0.9)"
          fontSize="9"
          fontFamily="monospace"
          fontWeight="600"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
        >
          MASTER BD
        </motion.text>
        <motion.text
          x="275"
          y="122"
          textAnchor="middle"
          fill="rgba(59,130,246,0.6)"
          fontSize="7"
          fontFamily="monospace"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
        >
          4.0 × 4.5 m
        </motion.text>

        {/* Kitchen */}
        <motion.rect
          x="55"
          y="175"
          width="100"
          height="55"
          rx="2"
          fill="rgba(249,115,22,0.15)"
          stroke="rgba(249,115,22,0.7)"
          strokeWidth="1.5"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.6, ease: "easeOut" }}
        />
        <motion.text
          x="105"
          y="202"
          textAnchor="middle"
          fill="rgba(249,115,22,0.9)"
          fontSize="8"
          fontFamily="monospace"
          fontWeight="600"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9 }}
        >
          KITCHEN
        </motion.text>

        {/* Bathroom */}
        <motion.rect
          x="165"
          y="175"
          width="90"
          height="55"
          rx="2"
          fill="rgba(6,182,212,0.15)"
          stroke="rgba(6,182,212,0.7)"
          strokeWidth="1.5"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.7, ease: "easeOut" }}
        />
        <motion.text
          x="210"
          y="202"
          textAnchor="middle"
          fill="rgba(6,182,212,0.9)"
          fontSize="8"
          fontFamily="monospace"
          fontWeight="600"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.0 }}
        >
          BATH
        </motion.text>

        {/* Balcony */}
        <motion.rect
          x="265"
          y="175"
          width="80"
          height="55"
          rx="2"
          fill="rgba(139,92,246,0.15)"
          stroke="rgba(139,92,246,0.7)"
          strokeWidth="1.5"
          strokeDasharray="4,3"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.8, ease: "easeOut" }}
        />
        <motion.text
          x="305"
          y="202"
          textAnchor="middle"
          fill="rgba(139,92,246,0.9)"
          fontSize="7"
          fontFamily="monospace"
          fontWeight="600"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.1 }}
        >
          BALCONY
        </motion.text>

        {/* Door swing arcs */}
        <motion.path
          d="M100 165 A20 20 0 0 1 120 165"
          stroke="rgba(250,204,21,0.6)"
          strokeWidth="1.5"
          fill="none"
          initial={{ opacity: 0, pathLength: 0 }}
          animate={{ opacity: 1, pathLength: 1 }}
          transition={{ delay: 1.2, duration: 0.5 }}
        />
        <motion.path
          d="M255 165 A20 20 0 0 0 235 165"
          stroke="rgba(59,130,246,0.6)"
          strokeWidth="1.5"
          fill="none"
          initial={{ opacity: 0, pathLength: 0 }}
          animate={{ opacity: 1, pathLength: 1 }}
          transition={{ delay: 1.3, duration: 0.5 }}
        />

        {/* Dimension lines */}
        <g stroke="rgba(148,163,184,0.4)" strokeWidth="0.5" fontSize="7" fontFamily="monospace" fill="rgba(148,163,184,0.6)">
          <line x1="55" y1="45" x2="345" y2="45" />
          <line x1="55" y1="45" x2="55" y2="38" />
          <line x1="345" y1="45" x2="345" y2="38" />
          <text x="200" y="40" textAnchor="middle">29.0 m</text>

          <line x1="25" y1="55" x2="25" y2="230" />
          <line x1="25" y1="55" x2="32" y2="55" />
          <line x1="25" y1="230" x2="32" y2="230" />
          <text x="18" y="142" textAnchor="middle" transform="rotate(-90 18,142)">17.5 m</text>
        </g>

        {/* North Arrow */}
        <g transform="translate(360, 50)">
          <motion.path
            d="M0 -15 L0 15 M-5 5 L0 -15 L5 5"
            stroke="rgba(250,204,21,0.9)"
            strokeWidth="2"
            fill="none"
            initial={{ opacity: 0, rotate: -90 }}
            animate={{ opacity: 1, rotate: 0 }}
            transition={{ delay: 1.5, duration: 0.6, ease: "easeOut" }}
          />
          <text x="0" y="25" textAnchor="middle" fill="rgba(250,204,21,0.9)" fontSize="8" fontFamily="monospace" fontWeight="600">N</text>
        </g>

        {/* Scale bar */}
        <g transform="translate(55, 280)">
          <line x1="0" y1="0" x2="50" y2="0" stroke="rgba(148,163,184,0.6)" strokeWidth="2" />
          <line x1="0" y1="-3" x2="0" y2="3" stroke="rgba(148,163,184,0.6)" strokeWidth="2" />
          <line x1="50" y1="-3" x2="50" y2="3" stroke="rgba(148,163,184,0.6)" strokeWidth="2" />
          <text x="25" y="14" textAnchor="middle" fill="rgba(148,163,184,0.7)" fontSize="7" fontFamily="monospace">5m</text>
        </g>
      </g>
    </svg>
  );
}