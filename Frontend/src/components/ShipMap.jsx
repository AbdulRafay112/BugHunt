'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

export default function ShipMap({ rooms, currentRoomIndex, onSelectRoom }) {
  const safeRooms = rooms.length > 0 ? rooms : [];
  const cur = safeRooms[currentRoomIndex] || safeRooms[0] || { x: 165, y: 95, color: '#b388ff', name: 'Ship' };
  const targetX = cur.x;
  const targetY = cur.y - 32;

  const prevRef = useRef({ x: targetX, y: targetY });
  const [arc, setArc] = useState({
    x: [targetX],
    y: [targetY],
    rotate: [0],
    duration: 0,
  });

  useEffect(() => {
    const prev = prevRef.current;
    if (prev.x === targetX && prev.y === targetY) return;
    const midX = (prev.x + targetX) / 2;
    const midY = Math.min(prev.y, targetY) - 46;
    const tilt = targetX >= prev.x ? 14 : -14;
    setArc({
      x: [prev.x, midX, targetX],
      y: [prev.y, midY, targetY],
      rotate: [0, tilt, 0],
      duration: 0.85,
    });
    prevRef.current = { x: targetX, y: targetY };
  }, [targetX, targetY]);

  const clearedCount = safeRooms.filter((r) => r.cleared).length;

  return (
    <div className="card map">
      <div className="map-head">
        <h2>Ship map</h2>
        <span className="progress" id="progress">
          {clearedCount} of {safeRooms.length} rooms cleared
        </span>
      </div>

      <svg className="ship" viewBox="0 0 320 260" role="img" aria-labelledby="mapTitle mapDesc">
        <title id="mapTitle">Ship levels and radar</title>
        <desc id="mapDesc">
          Top-down ship with rooms connected by corridors. Cleared rooms are filled, the current room pulses, and open
          rooms can be selected freely.
        </desc>

        <defs>
          <linearGradient id="radarSweep" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(124,240,181,0)" />
            <stop offset="100%" stopColor="rgba(124,240,181,0.22)" />
          </linearGradient>
        </defs>

        {/* radar */}
        <circle cx="160" cy="150" r="110" fill="none" stroke="rgba(124,240,181,.22)" strokeDasharray="3 6" />
        <circle cx="160" cy="150" r="70" fill="none" stroke="rgba(124,240,181,.12)" />
        <circle cx="160" cy="150" r="35" fill="none" stroke="rgba(124,240,181,.12)" />

        <motion.g
          style={{ originX: '160px', originY: '150px' }}
          animate={{ rotate: 360 }}
          transition={{ duration: 9, repeat: Infinity, ease: 'linear' }}
        >
          <path d="M160 150 L270 150 A110 110 0 0 0 245 79 Z" fill="url(#radarSweep)" opacity="0.55" />
        </motion.g>

        {/* dynamic corridors between consecutive rooms */}
        {safeRooms.map((room, i) => {
          if (i === 0) return null;
          const prev = safeRooms[i - 1];
          return (
            <line
              key={`corr-${prev.name}-${room.name}`}
              className="corr"
              x1={prev.x}
              y1={prev.y}
              x2={room.x}
              y2={room.y}
            />
          );
        })}

        {/* rooms */}
        {safeRooms.map((room, i) => {
          const done = room.cleared;
          const now = i === currentRoomIndex;
          const labelY = room.y <= 110 ? 70 : 186;
          const radius = i === 2 ? 21 : 19;

          let fillOpacity = 0.25;
          let txt = String(i + 1);
          let txtFill = room.color;

          if (done) {
            fillOpacity = 1;
            txt = '✓';
            txtFill = '#120a22';
          } else if (now) {
            fillOpacity = 0.5;
            txt = String(i + 1);
            txtFill = '#f3eefe';
          }

          return (
            <g
              key={room.name}
              id={`n${i + 1}`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectRoom(i)}
            >
              <circle
                className="room"
                cx={room.x}
                cy={room.y}
                r={radius}
                fill={room.color}
                stroke={room.color}
                fillOpacity={fillOpacity}
              />
              <text
                x={room.x}
                y={room.y + 4}
                textAnchor="middle"
                fontSize={i === 2 ? 14 : 13}
                fontFamily="ui-monospace, monospace"
                fill={txtFill}
              >
                {txt}
              </text>
              <text className="room-label" x={room.x} y={labelY}>
                {room.name}
              </text>
            </g>
          );
        })}

        {safeRooms.length > 0 && (
          <>
            <motion.g
              id="ring"
              animate={{ x: cur.x, y: cur.y }}
              transition={{ type: 'spring', stiffness: 140, damping: 18 }}
            >
              <circle className="ring" cx="0" cy="0" r="27" stroke={cur.color} />
            </motion.g>

            <motion.g
              id="astroBadge"
              animate={{ x: arc.x, y: arc.y, rotate: arc.rotate }}
              transition={{
                duration: arc.duration,
                ease: 'easeInOut',
                times: arc.x.length === 3 ? [0, 0.5, 1] : [0],
              }}
            >
              <motion.g
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
              >
                <image href="/assets/astronaut-rocket.png" x="-25" y="-25" width="50" height="50" />
              </motion.g>
            </motion.g>
          </>
        )}
      </svg>

      <div className="legend">
        <span>
          <span className="dot" style={{ background: '#b388ff' }} />
          Cleared (solid)
        </span>
        <span>
          <span className="dot" style={{ background: '#b388ff', opacity: 0.5 }} />
          Current
        </span>
        <span>
          <span className="dot" style={{ background: '#b388ff', opacity: 0.25 }} />
          Open
        </span>
      </div>

      <div className="levels" id="levelList">
        {safeRooms.map((r, i) => {
          const solvedInRoom = r.challenges.filter(
            (c) => c.status === 'solved' || c.status === 'accepted'
          ).length;
          const st = r.cleared
            ? 'Cleared'
            : i === currentRoomIndex
            ? `Current · ${solvedInRoom}/${r.challenges.length}`
            : `Open · ${solvedInRoom}/${r.challenges.length}`;
          return (
            <motion.button
              key={r.name}
              whileHover={{ x: 3 }}
              whileTap={{ scale: 0.99 }}
              className="level"
              type="button"
              onClick={() => onSelectRoom(i)}
            >
              <span>
                <span className="sw" style={{ background: r.color }} />
                {i + 1}. {r.name}
              </span>
              <span className="s">{st}</span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
