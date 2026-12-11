'use client';

import { useEffect } from 'react';

export default function SpaceBackdrop({ isGame, starsOnly = false }) {
  useEffect(() => {
    document.body.classList.toggle('game', Boolean(isGame));
    return () => {
      document.body.classList.remove('game');
    };
  }, [isGame]);

  return (
    <>
      {!starsOnly && <div className="bg-layer bg-login" aria-hidden="true" />}
      {!starsOnly && <div className="bg-layer bg-game" aria-hidden="true" />}
      <div className="bg-shade" aria-hidden="true" />
      <div className="stars" aria-hidden="true" />
    </>
  );
}
