'use client';

import { useEffect } from 'react';

export default function SpaceBackdrop({ isGame }) {
  useEffect(() => {
    document.body.classList.toggle('game', Boolean(isGame));
    return () => {
      document.body.classList.remove('game');
    };
  }, [isGame]);

  return (
    <>
      <div className="bg-layer bg-login" aria-hidden="true" />
      <div className="bg-layer bg-game" aria-hidden="true" />
      <div className="bg-shade" aria-hidden="true" />
      <div className="stars" aria-hidden="true" />
    </>
  );
}
