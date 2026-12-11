'use client';

import { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import LeaderboardScreen from '@/components/LeaderboardScreen';
import { teamApi } from '@/lib/api';

export default function ProjectorPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let timer;
    async function refresh() {
      try {
        const standings = await teamApi.publicLeaderboard();
        if (!cancelled) {
          setRows(standings);
          setError('');
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <main className="signal-app signal-projector" data-palette="ice">
        <LeaderboardScreen rows={rows} error={error} />
      </main>
    </MotionConfig>
  );
}
