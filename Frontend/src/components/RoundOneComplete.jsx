'use client';

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export default function RoundOneComplete({ onVisibilityChange }) {
  const heading = useRef(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => onVisibilityChange(false), reducedMotion ? 900 : 1650);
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
      <p className="signal-eyebrow">Diagnostics closed</p>
      <h2 ref={heading} id="round-one-complete-title" tabIndex={-1}>Round 1 complete.</h2>
      <p className="signal-support">Great work, crew. Your submitted attempts are saved.</p>
      <div className="signal-completion-line" aria-hidden="true" />
    </motion.section>
  );
}
