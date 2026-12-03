'use client';

import { motion, AnimatePresence } from 'framer-motion';

// 16 interlocking polygonal glass shards radiating from (50, 50) across a 100x100 viewport
const SHARDS = [
  { id: 0,  pts: '0,0 28,0 38,24 18,32 0,22',       dx: -38, dy: -34, rz: -28, rx: 32,  ry: -24, d: 0.02 },
  { id: 1,  pts: '28,0 54,0 50,28 38,24',           dx: -8,  dy: -44, rz: -18, rx: 40,  ry: 12,  d: 0.04 },
  { id: 2,  pts: '54,0 78,0 64,26 50,28',           dx: 14,  dy: -42, rz: 22,  rx: 36,  ry: -18, d: 0.03 },
  { id: 3,  pts: '78,0 100,0 100,26 78,34 64,26',   dx: 40,  dy: -36, rz: 30,  rx: -28, ry: 26,  d: 0.05 },
  { id: 4,  pts: '0,22 18,32 32,48 0,52',           dx: -46, dy: -10, rz: -24, rx: 18,  ry: 38,  d: 0.01 },
  { id: 5,  pts: '18,32 38,24 50,50 32,48',         dx: -26, dy: -18, rz: -38, rx: 46,  ry: -34, d: 0.00 },
  { id: 6,  pts: '38,24 50,28 64,26 50,50',         dx: 2,   dy: -32, rz: 16,  rx: 52,  ry: 18,  d: 0.00 },
  { id: 7,  pts: '64,26 78,34 100,26 100,52 68,48 50,50', dx: 42, dy: -12, rz: 26, rx: -22, ry: -35, d: 0.02 },
  { id: 8,  pts: '0,52 32,48 50,50 26,72 0,76',     dx: -44, dy: 14,  rz: -26, rx: -24, ry: 32,  d: 0.01 },
  { id: 9,  pts: '32,48 50,50 38,76 26,72',         dx: -20, dy: 24,  rz: 34,  rx: -42, ry: 26,  d: 0.00 },
  { id: 10, pts: '50,50 68,48 74,74 52,72',         dx: 22,  dy: 22,  rz: -32, rx: -44, ry: -28, d: 0.00 },
  { id: 11, pts: '68,48 100,52 100,78 74,74',       dx: 46,  dy: 14,  rz: 24,  rx: -20, ry: -36, d: 0.03 },
  { id: 12, pts: '0,76 26,72 22,100 0,100',         dx: -38, dy: 38,  rz: -32, rx: -30, ry: 22,  d: 0.04 },
  { id: 13, pts: '26,72 38,76 52,72 48,100 22,100', dx: -10, dy: 44,  rz: 20,  rx: -38, ry: -16, d: 0.02 },
  { id: 14, pts: '52,72 74,74 78,100 48,100',       dx: 14,  dy: 44,  rz: -22, rx: -36, ry: 20,  d: 0.03 },
  { id: 15, pts: '74,74 100,78 100,100 78,100',     dx: 40,  dy: 38,  rz: 28,  rx: 26,  ry: -28, d: 0.05 },
  { id: 16, pts: '38,76 50,50 52,72',               dx: -4,  dy: 36,  rz: 40,  rx: -50, ry: 15,  d: 0.00 },
];

const CRACK_LINES = [
  'M50,50 L38,24 L28,0',
  'M50,50 L50,28 L54,0',
  'M50,50 L64,26 L78,0',
  'M50,50 L68,48 L100,52',
  'M50,50 L74,74 L100,78',
  'M50,50 L52,72 L48,100',
  'M50,50 L38,76 L22,100',
  'M50,50 L32,48 L0,52',
  'M50,50 L18,32 L0,22',
  'M64,26 L78,34 L100,26',
  'M26,72 L0,76',
  'M74,74 L78,100',
];

export default function GlassShatterTransition({ active, roundNo }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          className="shatter-overlay"
          aria-hidden="true"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* Horizontal violet horizon flash & shockwave */}
          <motion.div
            className="shatter-horizon"
            initial={{ scaleX: 0.15, scaleY: 0.4, opacity: 0 }}
            animate={{ scaleX: [0.15, 1.15, 1.3], scaleY: [0.4, 1.8, 0.2], opacity: [0, 1, 0] }}
            transition={{ duration: 0.85, ease: 'easeOut' }}
          />
          <motion.div
            className="shatter-core-flash"
            initial={{ scale: 0.1, opacity: 0.95 }}
            animate={{ scale: 2.6, opacity: 0 }}
            transition={{ duration: 0.75, ease: 'easeOut' }}
          />

          {/* Crack web flash right before shards separate */}
          <svg
            className="shatter-cracks"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {CRACK_LINES.map((d, idx) => (
              <motion.path
                key={idx}
                d={d}
                fill="none"
                stroke="#f5d0fe"
                strokeWidth="0.32"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: [0, 1, 1], opacity: [0, 1, 0] }}
                transition={{ duration: 0.48, times: [0, 0.35, 1], ease: 'easeOut' }}
              />
            ))}
          </svg>

          {/* Flying 3D purple glass shards */}
          {SHARDS.map((shard) => (
            <motion.svg
              key={shard.id}
              className="shatter-shard"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              initial={{ x: '0vw', y: '0vh', rotate: 0, rotateX: 0, rotateY: 0, scale: 1, opacity: 0.95 }}
              animate={{
                x: `${shard.dx}vw`,
                y: `${shard.dy}vh`,
                rotate: shard.rz,
                rotateX: shard.rx,
                rotateY: shard.ry,
                scale: 1.14,
                opacity: 0,
              }}
              transition={{
                duration: 0.92,
                delay: 0.12 + shard.d,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <defs>
                <linearGradient id={`sg-${shard.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="rgba(179, 136, 255, 0.34)" />
                  <stop offset="50%" stopColor="rgba(26, 12, 52, 0.78)" />
                  <stop offset="100%" stopColor="rgba(216, 180, 254, 0.28)" />
                </linearGradient>
              </defs>
              <polygon
                points={shard.pts}
                fill={`url(#sg-${shard.id})`}
                stroke="rgba(240, 171, 252, 0.85)"
                strokeWidth="0.28"
              />
            </motion.svg>
          ))}

          {/* Brief center breach callout */}
          <motion.div
            className="shatter-label"
            initial={{ opacity: 0, scale: 0.86 }}
            animate={{ opacity: [0, 1, 1, 0], scale: [0.86, 1.04, 1, 1.1] }}
            transition={{ duration: 0.95, times: [0, 0.18, 0.7, 1] }}
          >
            ROUND {String(roundNo || 1).padStart(2, '0')} · ENTERING ARENA
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
