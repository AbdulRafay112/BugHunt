'use client';

import { motion } from 'framer-motion';
import { fmtRepairTime, fmtTime } from '@/lib/gameData';

export default function LeaderboardScreen({ rows, teamId, teamName, round, remainingSeconds, error }) {
  const isOwnTeam = (row) => teamId != null ? row.teamId === teamId : row.teamName === teamName;
  const ownTeam = rows?.find(isOwnTeam);
  const roundName = `Round ${String(round?.roundNo ?? 1).padStart(2, '0')}`;
  const clockLabel = {
    running: `${roundName} · Time left`, paused: `${roundName} · Paused`, intermission: 'Break · Time left',
  }[round?.status];

  return (
    <motion.section
      className="signal-standings"
      id="s-board"
      aria-labelledby="standings-title"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <header className="signal-standings-header">
        <div>
          <p className="signal-eyebrow">Bug Hunt leaderboard</p>
          <h1 id="standings-title">Standings</h1>
        </div>
        {clockLabel && (
          <div className="signal-standings-clock">
            <span>{clockLabel}</span>
            <strong className={remainingSeconds <= 300 ? 'low' : undefined} id="boardTimer">
              {fmtTime(remainingSeconds)}
            </strong>
          </div>
        )}
      </header>

      {ownTeam && (
        <div className="signal-standings-team">
          <div><span>Your team</span><strong>{ownTeam.teamName}</strong></div>
          <div><span>Rank</span><strong>#{ownTeam.rank}</strong></div>
          <div><span>Total points</span><strong>{ownTeam.totalPoints ?? 0}</strong></div>
        </div>
      )}

      {error && <p className="signal-standings-error" role="status">Could not refresh standings. {error}</p>}

      <div className="signal-standings-scroll" role="region" aria-label="Leaderboard rankings" tabIndex={0}>
        <table className="signal-standings-table" aria-label="Team scores by round">
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Team</th>
              <th scope="col" className="score-total">Total</th>
              <th scope="col">Round 01</th>
              <th scope="col">Round 02</th>
              <th scope="col">Solved</th>
              <th scope="col">Repair time</th>
            </tr>
          </thead>
          <tbody>
            {!rows?.length && (
              <tr><td colSpan={7} className="signal-standings-empty">
                {error ? 'Standings are temporarily unavailable.' : rows ? 'No teams are on the leaderboard yet.' : 'Loading standings…'}
              </td></tr>
            )}
            {rows?.map((row, index) => {
              const rank = row.rank ?? index + 1;
              const own = isOwnTeam(row);
              const ranked = row.challengesSolved > 0 && rank <= 3;
              return (
                <motion.tr
                  key={row.teamId ?? row.teamName}
                  data-own-team={own || undefined}
                  layout="position"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ layout: { duration: 0.28 }, opacity: { delay: Math.min(index, 8) * 0.035 } }}
                >
                  <td><span className="signal-standings-rank" data-leading={ranked || undefined}>{rank}</span></td>
                  <th scope="row">{row.teamName}{own && <span className="signal-standings-you">You</span>}</th>
                  <td className="score-total">{row.totalPoints ?? 0}</td>
                  <td>{row.round1Points ?? 0}</td>
                  <td>{row.round2Points ?? 0}</td>
                  <td>{row.challengesSolved ?? 0}</td>
                  <td>{fmtRepairTime(row.repairTimeSeconds)}</td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </motion.section>
  );
}
