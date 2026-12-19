'use client';

import { useEffect, useRef } from 'react';
import { courierParts, createCourierScene, syncCourier } from '@/lib/courier-scene';

export default function CourierPanel({ rooms, currentRoomIndex, judging }) {
  const sky = useRef(null);
  const ship = useRef(null);
  const scene = useRef(null);
  const active = courierParts[currentRoomIndex];
  const repaired = rooms.filter(room => room.cleared).length;
  const ready = repaired === rooms.length;

  useEffect(() => {
    const renderer = createCourierScene(sky.current, ship.current);
    scene.current = renderer;
    return () => renderer?.destroy();
  }, []);

  useEffect(() => {
    scene.current?.display(active?.id, judging);
  }, [active, judging]);

  useEffect(() => {
    syncCourier(scene.current, rooms);
  }, [rooms]);

  return (
    <figure className="zero-courier">
      <figcaption>
        <span>Courier</span>
        <strong role="status" data-ready={ready}>
          {ready ? 'Online' : repaired ? 'Repairing' : 'Damaged'} &middot; {repaired}/{rooms.length}
        </strong>
      </figcaption>
      <div className="courier-view" inert={judging}>
        <canvas ref={sky} aria-hidden="true" />
        <canvas ref={ship} className="courier-ship" tabIndex={0}
          aria-label="3D courier. Drag or use arrow keys to rotate." />
        <span className="zero-orbit-tip" aria-hidden="true">Drag to rotate</span>
      </div>
      <div className="zero-part-label">
        <span>Q{currentRoomIndex + 1} &middot; {active?.name}</span>
        <span>{rooms[currentRoomIndex]?.cleared ? 'Repaired' : judging ? 'Checking' : 'Repair needed'}</span>
      </div>
      <div className="zero-repair-track" aria-hidden="true">
        {rooms.map((room, index) => (
          <i key={room.challenges[0].id} data-repaired={room.cleared}
            data-current={index === currentRoomIndex} title={courierParts[index]?.name} />
        ))}
      </div>
    </figure>
  );
}
