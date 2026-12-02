'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LANGUAGES, LANGUAGE_MAP, fmtTime } from '@/lib/gameData';

export default function WaitingRoomScreen({
  team,
  roundState,
  roundError,
  remainingSeconds,
  onLockLanguage,
  onEnterArena,
  onOpenLeaderboard,
}) {
  const [pickedLang, setPickedLang] = useState(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [lockErr, setLockErr] = useState('');

  async function handleConfirmLanguage() {
    if (!pickedLang || lockBusy) return;
    setLockErr('');
    setLockBusy(true);
    try {
      await onLockLanguage(pickedLang);
    } catch (err) {
      setLockErr(err?.message || 'Could not lock language. Try again.');
    } finally {
      setLockBusy(false);
    }
  }

  const hasLockedLang = Boolean(team?.language);
  const lockedLang = hasLockedLang ? LANGUAGE_MAP[team.language] || { name: team.language } : null;
  const roundStatus = roundState?.status;
  const roundNo = roundState?.roundNo || 1;
  const isRoundPlayable = roundStatus === 'running' || roundStatus === 'paused';

  return (
    <motion.section
      className="screen"
      id="s-waiting"
      role="tabpanel"
      aria-labelledby="t-waiting"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="waiting-shell">
        <div className="card waiting-banner">
          <div>
            <div className="label">Airlock · Waiting room</div>
            <h1>
              {hasLockedLang
                ? `${team?.name || 'Squad'} · Standby`
                : `Welcome, ${team?.name || 'Squad'} — Choose your language`}
            </h1>
            <p className="muted" style={{ margin: 0 }}>
              {hasLockedLang
                ? `Locked into ${lockedLang?.name}. You will enter the Arena automatically when organizers start the round.`
                : 'Select Python, C++, or Java before the round starts. One language per team; once locked in, it cannot be changed.'}
            </p>
          </div>

          {hasLockedLang && (
            <span className="waiting-status-chip locked">
              <span className="pulse-dot" aria-hidden="true" />
              {lockedLang?.name} locked in
            </span>
          )}
        </div>

        <AnimatePresence mode="wait">
          {!hasLockedLang ? (
            <motion.div
              key="waiting-lang-picker"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
              className="card"
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div>
                  <div className="label">Step 1 · Compiler Loadout</div>
                  <h2 style={{ margin: '4px 0 0' }}>Pick your squad language</h2>
                </div>
              </div>

              <div className="lang-grid" role="group" aria-label="Programming language">
                {LANGUAGES.map((lang, idx) => {
                  const isSelected = pickedLang === lang.id;
                  return (
                    <motion.button
                      key={lang.id}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={lockBusy}
                      onClick={() => setPickedLang(lang.id)}
                      className={`lang-card ${isSelected ? 'selected' : ''}`}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.06, duration: 0.28 }}
                      whileHover={{ y: -3, scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                    >
                      {isSelected && (
                        <motion.div
                          layoutId="langSelectedGlow"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            borderRadius: 15,
                            border: `2px solid ${lang.accent}`,
                            pointerEvents: 'none',
                          }}
                          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                        />
                      )}
                      <div className="lang-card-top">
                        <span
                          className="lang-badge"
                          style={{ color: lang.accent, borderColor: `${lang.accent}44` }}
                        >
                          {lang.badge}
                        </span>
                        <span className="lang-tag">{lang.tag}</span>
                      </div>
                      <div className="lang-name">{lang.name}</div>
                      <p className="lang-desc">{lang.description}</p>
                      <pre className="lang-snippet">{lang.snippet}</pre>
                    </motion.button>
                  );
                })}
              </div>

              <div className="lang-lock-footer">
                <div className="lock-warning">
                  <span>⚠️</span>
                  <span>
                    Your team uses this language for the whole event.
                  </span>
                </div>

                <motion.button
                  type="button"
                  className="primary"
                  disabled={!pickedLang || lockBusy}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleConfirmLanguage}
                >
                  {lockBusy ? 'Confirming…' : pickedLang
                    ? `Confirm ${LANGUAGE_MAP[pickedLang].name}`
                    : 'Confirm language'}
                </motion.button>
              </div>

              {lockErr ? (
                <div className="err" role="alert" style={{ marginTop: 10 }}>
                  {lockErr}
                </div>
              ) : null}
            </motion.div>
          ) : (
            <motion.div
              key="waiting-status-gate"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.28 }}
              className="card"
            >
              <div className="gate-center" style={{ padding: '30px 16px' }}>
                {!isRoundPlayable && roundStatus !== 'ended' && (
                  <div className="orbit-loader" aria-hidden="true">
                    <motion.div
                      className="orbit-ring outer"
                      animate={{ rotate: 360 }}
                      transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
                    />
                    <motion.div
                      className="orbit-ring inner"
                      animate={{ rotate: -360 }}
                      transition={{ duration: 2.8, repeat: Infinity, ease: 'linear' }}
                    />
                    <motion.img
                      src="/assets/astronaut-rocket.png"
                      alt=""
                      className="orbit-astro"
                      animate={{ y: [0, -5, 0] }}
                      transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  </div>
                )}

                {roundError ? (
                  <h2 role="status" style={{ fontSize: '1.5rem', margin: '8px 0' }}>
                    Could not check round status. Retrying…
                  </h2>
                ) : !roundStatus ? (
                  <h2 role="status" style={{ fontSize: '1.5rem', margin: '8px 0' }}>
                    Checking round status…
                  </h2>
                ) : roundStatus === 'intermission' ? (
                  <>
                    <div className="label">Break · Intermission</div>
                    <h2 style={{ fontSize: '1.5rem', margin: '8px 0' }}>Round 2 is next</h2>
                    <div className="timer" style={{ margin: '8px 0' }}>
                      {fmtTime(remainingSeconds)}
                    </div>
                    <p className="muted" style={{ margin: 0, maxWidth: 480 }}>
                      Stand by, {team?.name}. Your {lockedLang?.name} loadout is ready and the Arena will unlock
                      automatically when organizers start Round 2.
                    </p>
                  </>
                ) : roundStatus === 'ended' ? (
                  <>
                    <div className="label">Mission complete</div>
                    <h2 style={{ fontSize: '1.5rem', margin: '8px 0' }}>Event has ended</h2>
                    <p className="muted" style={{ margin: '0 0 16px', maxWidth: 480 }}>
                      Submissions are closed. Check your final standings on the Leaderboard.
                    </p>
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      className="primary"
                      onClick={onOpenLeaderboard}
                    >
                      View Leaderboard →
                    </motion.button>
                  </>
                ) : isRoundPlayable ? (
                  <>
                    <div className="label">Round {roundNo} active</div>
                    <h2 role="status" style={{ fontSize: '1.5rem', margin: '8px 0' }}>
                      {roundStatus === 'paused' ? 'Round paused' : 'Arena unlocked!'}
                    </h2>
                    <div className="timer" style={{ margin: '8px 0' }}>
                      {fmtTime(remainingSeconds)}
                    </div>
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      className="primary"
                      onClick={onEnterArena}
                    >
                      Enter Arena →
                    </motion.button>
                  </>
                ) : (
                  <>
                    <div className="label">Standby · Waiting for organizers</div>
                    <h2 style={{ fontSize: '1.5rem', margin: '8px 0' }}>
                      Waiting for Round {roundNo} to start
                    </h2>
                    <p className="muted" style={{ margin: 0, maxWidth: 500 }}>
                      Squad <strong>{team?.name}</strong> is locked into <strong>{lockedLang?.name}</strong>. Checking
                      organizer status every 5 seconds…
                    </p>
                  </>
                )}

              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
