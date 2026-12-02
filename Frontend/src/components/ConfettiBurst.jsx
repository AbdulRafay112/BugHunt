'use client';

import { motion, AnimatePresence } from 'framer-motion';

const COLORS = ['#5fd4ff', '#b388ff', '#ffd166', '#ff7aa8', '#7cf0b5', '#e2c8ff'];

export default function ConfettiBurst({ burstKey }) {
  const pieces = Array.from({ length: 28 }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = (i % 7) * 0.04;
    const duration = 1.6 + (i % 5) * 0.25;
    const rotate = (i % 2 === 0 ? 1 : -1) * (360 + (i * 45) % 360);
    return { id: i, left, delay, duration, rotate, color: COLORS[i % COLORS.length] };
  });

  return (
    <AnimatePresence>
      {burstKey > 0 && (
        <div
          key={burstKey}
          aria-hidden="true"
          style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 50, overflow: 'hidden' }}
        >
          {pieces.map((p) => (
            <motion.div
              key={p.id}
              initial={{ y: -20, x: 0, rotate: 0, opacity: 1 }}
              animate={{
                y: '108vh',
                x: (p.id % 2 === 0 ? 1 : -1) * (25 + (p.id * 9) % 60),
                rotate: p.rotate,
                opacity: [1, 1, 0],
              }}
              transition={{ duration: p.duration, delay: p.delay, ease: 'easeIn' }}
              style={{
                position: 'fixed',
                top: 0,
                left: `${p.left}vw`,
                width: 9,
                height: 14,
                borderRadius: 2,
                background: p.color,
              }}
            />
          ))}
        </div>
      )}
    </AnimatePresence>
  );
}
