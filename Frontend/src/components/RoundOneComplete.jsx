'use client';

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export default function RoundOneComplete({ signals, onVisibilityChange }) {
  const heading = useRef(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => onVisibilityChange(false), reducedMotion ? 3000 : 4800);
    return () => clearTimeout(timer);
  }, [onVisibilityChange, reducedMotion]);

  return (
    <motion.section
      className="signal-break-card signal-round-complete"
      aria-labelledby="round-one-complete-title"
      initial={{ opacity: 0, x: reducedMotion ? 0 : 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: reducedMotion ? 0 : -36 }}
      transition={{ duration: reducedMotion ? 0 : 0.3 }}
    >
      <span className="signal-completion-mark" aria-hidden="true">✓</span>
      <p className="signal-eyebrow">Round 1 complete</p>
      <h2 ref={heading} id="round-one-complete-title" tabIndex={-1}>Courier in range.</h2>
      {signals.total > 0 && <p className="signal-support">Your crew recovered {signals.recovered} of {signals.total} diagnostic signals.</p>}
      <p className="signal-support">Mission Control has confirmed the coordinates. Your capsule is turning toward the courier. Look through the viewport during the break.</p>
      <div className="signal-completion-line" aria-hidden="true" />
    </motion.section>
  );
}
