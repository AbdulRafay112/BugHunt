'use client';

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { createCourierScene } from '@/lib/courier-scene';
import { resolveSystemId } from './CourierPanel';

export default function RoundTwoComplete({ rooms, onViewStandings }) {
  const heading = useRef(null);
  const sky = useRef(null);
  const ship = useRef(null);
  const reduceMotion = useReducedMotion();
  const cleared = rooms.filter(room => room.cleared).length;
  const escaped = rooms.length > 0 && cleared === rooms.length;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const scene = createCourierScene(sky.current, ship.current, undefined, { diagnostics: false });
    const systems = rooms.map((room, index) => resolveSystemId(room.systemName ?? room.name, index));
    for (const system of new Set(systems)) {
      if (rooms.every((room, index) => systems[index] !== system || room.cleared)) scene?.repair(system, false);
    }
    const launchTimer = escaped && !reduceMotion ? setTimeout(() => scene?.launch(true), 2200) : null;
    return () => {
      clearTimeout(launchTimer);
      scene?.destroy();
    };
  }, [rooms, escaped, reduceMotion]);

  return (
    <motion.section className="mission-finale" aria-labelledby="mission-finale-title"
      initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="mission-finale-view" aria-hidden="true"
        initial={reduceMotion ? false : { clipPath: 'inset(48% 0 round 12px)' }}
        animate={{ clipPath: 'inset(0% 0 round 12px)' }} transition={{ duration: reduceMotion ? 0 : 1.05, ease: 'easeOut' }}>
        <canvas ref={sky} /><canvas ref={ship} className="mission-finale-ship" />
      </motion.div>
      <motion.div className="mission-finale-report" initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }} transition={{ delay: reduceMotion ? 0 : .55 }}>
        <p className="signal-eyebrow">Round 2 complete</p>
        <h2 id="mission-finale-title" ref={heading} tabIndex={-1}>{escaped ? 'The way home is open.' : 'Mission debrief.'}</h2>
        {rooms.length > 0 && <p>{escaped
          ? 'The courier has power, a heading, and everyone aboard. Mission Control, we’re coming home.'
          : `Your crew restored ${cleared} of ${rooms.length} sectors. The courier stays in position with its beacon on. Mission Control has the coordinates and is sending a recovery crew.`}</p>}
        <button type="button" className="signal-primary" onClick={onViewStandings}>View final standings</button>
      </motion.div>
    </motion.section>
  );
}
