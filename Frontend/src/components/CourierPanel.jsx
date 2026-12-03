'use client';

import { useEffect, useRef, useState } from 'react';
import { createCourierScene } from '@/lib/courier-scene';

const ids = ['oxygen', 'navigation', 'power'];

export default function CourierPanel({ rooms, currentRoomIndex, onSelectRoom, judging, acceptedRoomIndex }) {
  const sky = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const [departed, setDeparted] = useState(false);
  const [canvasAvailable, setCanvasAvailable] = useState(true);
  const ready = rooms.length > 0 && rooms.every(room => room.cleared);

  useEffect(() => {
    const renderer = createCourierScene(sky.current, canvas.current, () => setDeparted(true));
    scene.current = renderer;
    if (!renderer) setCanvasAvailable(false);
    return () => renderer?.destroy();
  }, []);

  useEffect(() => {
    const renderer = scene.current;
    if (!renderer) return;
    renderer.display(ids[currentRoomIndex], judging);
    rooms.forEach((room, index) => {
      if (room.cleared) renderer.repair(ids[index], index === acceptedRoomIndex);
    });
    if (ready) renderer.launch(acceptedRoomIndex >= 0);
  }, [rooms, currentRoomIndex, judging, ready, acceptedRoomIndex]);

  return (
    <aside className="card courier-panel" aria-label="Courier status">
      <h2>Courier status</h2>
      <div className="courier-view">
        <canvas ref={sky} className="courier-sky" aria-hidden="true" />
        <canvas ref={canvas} className="courier-ship" tabIndex={canvasAvailable ? 0 : undefined}
          aria-label="3D courier. Use the arrow keys to rotate." />
        {(departed || (!canvasAvailable && ready)) && <p className="courier-feedback" role="status">Courier clear. All repairs complete.</p>}
        {!departed && acceptedRoomIndex >= 0 && <p className="courier-feedback" role="status">
          {rooms[acceptedRoomIndex]?.name} repair accepted.
        </p>}
      </div>
      {canvasAvailable && !departed && <p className="muted">Drag or use the arrow keys to rotate the ship.</p>}
      <ul className="courier-systems" aria-label="Ship systems">
        {rooms.map((room, index) => (
          <li key={room.name}>
            <button type="button" aria-pressed={currentRoomIndex === index} onClick={() => onSelectRoom(index)}>
              <span>{room.name}</span><span>{room.cleared ? 'Online' : 'Needs repair'}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
