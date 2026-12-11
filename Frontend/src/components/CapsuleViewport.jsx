'use client';

import { useEffect, useRef } from 'react';
import { createCourierScene } from '@/lib/courier-scene';

const readouts = {
  drift: ['Passive scan', 'Awaiting distress signal'],
  beacon: ['Beacon acquired', 'Triangulating signal'],
  located: ['Coordinates locked', 'Courier tracked'],
  approach: ['Approach corridor', 'Awaiting docking clearance'],
};

export default function CapsuleViewport({ phase }) {
  const sky = useRef(null);
  const ship = useRef(null);
  const approaching = phase === 'approach';
  const [status, detail] = readouts[phase];

  useEffect(() => {
    if (!approaching) return;
    const scene = createCourierScene(sky.current, ship.current, undefined, { diagnostics: false });
    return () => scene?.destroy();
  }, [approaching]);

  return (
    <figure className="capsule-scene" data-phase={phase}>
      <div className="capsule-window" aria-hidden="true">
        <div className="capsule-space">
          {approaching ? <>
            <canvas ref={sky} />
            <canvas ref={ship} className="capsule-approach-ship" />
          </> : <div className="capsule-star-field" />}
          <span className="capsule-target"><i /></span>
        </div>
        <span className="capsule-glass" />
        <span className="capsule-readout">{status}</span>
        <span className="capsule-console"><i /><i /><i /></span>
      </div>
      <figcaption><strong>Emergency capsule viewport</strong><span>{detail}</span></figcaption>
    </figure>
  );
}
