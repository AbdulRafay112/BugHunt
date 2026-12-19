'use client';

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { courierParts, createCourierScene, syncCourier } from '@/lib/courier-scene';

export default function RoundTwoComplete({ rooms, launching, onViewStandings }) {
  const heading = useRef(null);
  const sky = useRef(null);
  const ship = useRef(null);
  const reduceMotion = useReducedMotion();
  const cleared = rooms.filter(room => room.cleared).length;
  const standings = useRef(onViewStandings);

  useEffect(() => {
    standings.current = onViewStandings;
  }, [onViewStandings]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const showBoard = () => standings.current();
    const scene = createCourierScene(sky.current, ship.current, showBoard, { diagnostics: false });
    syncCourier(scene, rooms);
    if (launching) {
      // Start from the last confirmed model so the final part visibly locks into place.
      for (const { id } of courierParts) scene?.repair(id, 1);
      scene?.launch();
    }
    // A hidden tab can suspend the renderer before its departure callback.
    const fallback = launching ? setTimeout(showBoard, scene ? 5000 : 800) : null;
    return () => {
      clearTimeout(fallback);
      scene?.destroy();
    };
  }, [rooms, launching]);

  return (
    <motion.section className="mission-finale" data-launching={launching} aria-labelledby="mission-finale-title"
      initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="mission-finale-view" aria-hidden="true"
        initial={reduceMotion || launching ? false : { clipPath: 'inset(48% 0 round 12px)' }}
        animate={{ clipPath: 'inset(0% 0 round 12px)' }} transition={{ duration: reduceMotion ? 0 : 1.05, ease: 'easeOut' }}>
        <canvas ref={sky} /><canvas ref={ship} className="mission-finale-ship" />
      </motion.div>
      <motion.div className="mission-finale-report" initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }} transition={{ delay: reduceMotion ? 0 : .55 }}>
        <p className="signal-eyebrow">Round 2 complete</p>
        <h2 id="mission-finale-title" ref={heading} tabIndex={-1}>{launching ? 'All systems online.' : 'Mission debrief.'}</h2>
        {launching ? (
          <p role="status">10/10 repairs complete. Engines starting. Opening the leaderboard…</p>
        ) : (
          <>
            {rooms.length > 0 && <p>Your crew restored {cleared} of {rooms.length} sectors. Mission Control is sending a recovery crew.</p>}
            <button type="button" className="signal-primary" onClick={onViewStandings}>View final standings</button>
          </>
        )}
      </motion.div>
    </motion.section>
  );
}
