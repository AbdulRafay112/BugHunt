'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createCourierScene } from '@/lib/courier-scene';

const fallbackIds = ['oxygen', 'navigation', 'power'];

function resolveSystemId(roomName, index) {
  const lower = String(roomName || '').toLowerCase();
  if (lower.includes('life') || lower.includes('oxygen')) return 'oxygen';
  if (lower.includes('nav')) return 'navigation';
  if (lower.includes('thrust') || lower.includes('power') || lower.includes('engine')) return 'power';
  return fallbackIds[index % fallbackIds.length];
}

export default function CourierPanel({
  rooms,
  currentRoomIndex,
  onSelectRoom,
  judging,
  acceptedRoomIndex,
  handoffTargetName,
}) {
  const sky = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const [departed, setDeparted] = useState(false);
  const [canvasAvailable, setCanvasAvailable] = useState(true);

  const repairRooms = useMemo(() => rooms.slice(0, 3), [rooms]);
  const clearedCount = repairRooms.filter((room) => room.cleared).length;
  const ready = repairRooms.length > 0 && clearedCount === repairRooms.length;
  const readiness = departed
    ? 'CLEAR'
    : ready
    ? 'DEPARTING'
    : clearedCount > 0
    ? 'RESTORING'
    : 'STRANDED';

  useEffect(() => {
    const renderer = createCourierScene(sky.current, canvas.current, () => setDeparted(true));
    scene.current = renderer;
    if (!renderer) setCanvasAvailable(false);
    return () => renderer?.destroy();
  }, []);

  useEffect(() => {
    const renderer = scene.current;
    if (!renderer || repairRooms.length === 0) return;
    const activeRoom = repairRooms[currentRoomIndex] || repairRooms[0];
    renderer.display(resolveSystemId(activeRoom?.name, currentRoomIndex), judging);
    repairRooms.forEach((room, index) => {
      if (room.cleared) {
        renderer.repair(resolveSystemId(room.name, index), index === acceptedRoomIndex);
      }
    });
    if (ready) renderer.launch(acceptedRoomIndex >= 0);
  }, [repairRooms, currentRoomIndex, judging, ready, acceptedRoomIndex]);

  return (
    <aside className="card courier-panel" aria-label="Courier status">
      <h2>Courier status</h2>
      <div className="repair-view-label">
        <span>CREW RESCUE VESSEL</span>
        <span>{readiness}</span>
      </div>
      <div className="courier-view">
        <canvas ref={sky} className="courier-sky" aria-hidden="true" />
        <canvas
          ref={canvas}
          className="courier-ship"
          tabIndex={canvasAvailable ? 0 : undefined}
          aria-label="3D courier. Drag or use arrow keys to rotate."
        />
        {(departed || (!canvasAvailable && ready)) && (
          <p className="courier-feedback" role="status">
            All three repairs complete. Courier safely away.
          </p>
        )}
        {!departed && acceptedRoomIndex >= 0 && (
          <p className="courier-feedback" role="status">
            {repairRooms[acceptedRoomIndex]?.name} repair accepted.
          </p>
        )}
      </div>

      {canvasAvailable && !departed && (
        <p className="muted" style={{ fontSize: '0.78rem', fontFamily: 'var(--mono)', marginTop: 8 }}>
          Drag to orbit · {clearedCount} / {repairRooms.length} systems online
        </p>
      )}

      <div className="repair-track" aria-hidden="true">
        {[0, 1, 2].map((idx) => (
          <span key={idx} className={idx < clearedCount ? 'lit' : ''} />
        ))}
      </div>

      {handoffTargetName && (
        <p className="repair-handoff" role="status">
          System restored. Loading {handoffTargetName}…
        </p>
      )}

      <ul className="courier-systems" aria-label="Ship systems">
        {repairRooms.map((room, index) => (
          <li key={room.name}>
            <button
              type="button"
              className={acceptedRoomIndex === index ? 'system-flash' : ''}
              data-online={room.cleared ? 'true' : 'false'}
              aria-pressed={currentRoomIndex === index}
              onClick={() => onSelectRoom(index)}
            >
              <span>{room.name}</span>
              <span>{room.cleared ? 'Online' : 'Offline'}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
