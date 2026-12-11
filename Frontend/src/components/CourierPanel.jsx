'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createCourierScene } from '@/lib/courier-scene';

const fallbackIds = ['oxygen', 'navigation', 'power'];

export function resolveSystemId(roomName, index) {
  const lower = String(roomName || '').toLowerCase();
  if (lower.includes('life') || lower.includes('oxygen')) return 'oxygen';
  if (lower.includes('nav')) return 'navigation';
  if (lower.includes('thrust') || lower.includes('power') || lower.includes('engine')) return 'power';
  return fallbackIds[index % fallbackIds.length];
}

export default function CourierPanel({
  skyHost,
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

  const repairRooms = rooms;
  const systems = useMemo(() => fallbackIds.map(system => [system, rooms.filter((room, index) =>
    resolveSystemId(room.systemName ?? room.name, index) === system)]), [rooms]);
  const clearedCount = repairRooms.filter((room) => room.cleared).length;
  const ready = rooms.length > 0 && rooms.every(room => room.cleared);
  const readiness = departed
    ? 'CLEAR'
    : ready
    ? 'DEPARTING'
    : clearedCount > 0
    ? 'RESTORING'
    : 'STRANDED';

  useEffect(() => {
    if (!skyHost) return;
    const renderer = createCourierScene(sky.current, canvas.current, () => setDeparted(true));
    scene.current = renderer;
    if (!renderer) setCanvasAvailable(false);
    return () => {
      renderer?.destroy();
      scene.current = null;
    };
  }, [skyHost]);

  useEffect(() => {
    const renderer = scene.current;
    if (!renderer || repairRooms.length === 0) return;
    const activeRoom = repairRooms[currentRoomIndex] || repairRooms[0];
    renderer.display(resolveSystemId(activeRoom?.systemName ?? activeRoom?.name, currentRoomIndex), judging);
    const accepted = repairRooms[acceptedRoomIndex];
    for (const [system, sectors] of systems) {
      if (sectors.length && sectors.every(room => room.cleared)) renderer.repair(system, sectors.includes(accepted));
    }
    if (ready) renderer.launch(acceptedRoomIndex >= 0);
  }, [skyHost, repairRooms, systems, currentRoomIndex, judging, ready, acceptedRoomIndex]);

  return (
    <aside className="card courier-panel" aria-label="Courier status">
      {skyHost && createPortal(<canvas ref={sky} className="courier-sky" />, skyHost)}
      <h2>Courier status</h2>
      <div className="repair-view-label">
        <span>CREW RESCUE VESSEL</span>
        <span>{readiness}</span>
      </div>
      <p className="courier-docking-note" key={readiness}>
        {ready ? 'All systems responding. Release the docking clamps and follow the route home.'
          : clearedCount > 0 ? 'Repair confirmed. Keep working through the next unlocked sector to bring the courier back online.'
          : 'Docking clamps secure. The crew is aboard and the service terminal is responding. Start with the first open repair.'}
      </p>
      <div className="courier-view">
        <canvas
          ref={canvas}
          className="courier-ship"
          tabIndex={canvasAvailable ? 0 : undefined}
          aria-label="3D courier. Drag or use arrow keys to rotate."
        />
        {(departed || (!canvasAvailable && ready)) && (
          <p className="courier-feedback" role="status">
            Courier clear. All repairs complete.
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
          Drag to orbit · {clearedCount} / {repairRooms.length} sectors repaired
        </p>
      )}

      <div className="repair-track" aria-hidden="true">
        {repairRooms.map((room, idx) => (
          <span key={room.name} className={room.cleared ? 'lit' : ''} />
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
              disabled={room.locked}
              onClick={() => onSelectRoom(index)}
            >
              <span>{room.name}</span>
              <span>{room.cleared ? 'Repaired' : room.locked ? 'Locked' : 'Ready'}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
