'use client';

import { motion } from 'framer-motion';
import { fmtRepairTime, fmtTime } from '@/lib/gameData';

export default function LeaderboardScreen({ rows, teamId, teamName, roundNo, remainingSeconds, error }) {
  return (
    <motion.section
      className="screen"
      id="s-board"
      role="tabpanel"
      aria-labelledby="t-board"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="lb-top">
        <div>
          <div className="label">Live leaderboard</div>
          <h1>Standings</h1>
          <span className="live">Live</span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="muted">Round {String(roundNo || 1).padStart(2, '0')} timer</div>
          <div className={`timer ${remainingSeconds <= 300 ? 'low' : ''}`} id="boardTimer">
            {fmtTime(remainingSeconds)}
          </div>
        </div>
      </div>

      {error ? (
        <div className="admin-alert error" style={{ marginBottom: 14 }}>
          Could not refresh standings: {error}
        </div>
      ) : null}

      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Team</th>
              <th className="num">Round 01</th>
              <th className="num">Round 02</th>
              <th className="num">Total</th>
              <th className="num">Solved</th>
              <th className="num">Repair time</th>
            </tr>
          </thead>
          <tbody id="lbBody">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="muted">
                  No standings returned by the API yet.
                </td>
              </tr>
            ) : (
              rows.map((t, i) => {
                const r = t.rank ?? i + 1;
                const cls = r <= 3 ? `r${r}` : '';
                const isMe =
                  (teamId && t.teamId === teamId) || (teamName && t.teamName === teamName);

                return (
                  <motion.tr
                    key={`${t.teamId ?? t.teamName}-${r}`}
                    className={`${cls}${isMe ? ' me' : ''}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04, duration: 0.24 }}
                  >
                    <td>
                      <span className={`rank ${cls}`}>{r}</span>
                      {r === 1 ? <span className="crown">TOP</span> : null}
                    </td>
                    <td>{t.teamName}</td>
                    <td className="num">{t.round1Points ?? 0}</td>
                    <td className="num">{t.round2Points ?? 0}</td>
                    <td className="num">
                      <strong>{t.totalPoints ?? 0}</strong>
                    </td>
                    <td className="num">{t.challengesSolved ?? 0}</td>
                    <td className="num">{fmtRepairTime(t.repairTimeSeconds)}</td>
                  </motion.tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </motion.section>
  );
}
