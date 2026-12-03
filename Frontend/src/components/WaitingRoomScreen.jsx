'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LANGUAGES, LANGUAGE_MAP, fmtTime } from '@/lib/gameData';
import CoderStationArt from './CoderStationArt';

export default function WaitingRoomScreen({
  team,
  selectedRound,
  roundState,
  roundError,
  remainingSeconds,
  onLockLanguage,
  onSelectRound,
  onOpenLeaderboard,
}) {
  const [pickedLang, setPickedLang] = useState(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [lockErr, setLockErr] = useState('');

  const [draftRound, setDraftRound] = useState(null);

  async function handleConfirmLanguage() {
    if (!pickedLang) return;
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

  function handleConfirmRound() {
    if (!draftRound) return;
    onSelectRound(draftRound);
  }

  const hasLockedLang = Boolean(team?.language);
  const lockedLang = hasLockedLang
    ? LANGUAGE_MAP[team.language] || { name: team.language, badge: team.language?.toUpperCase() }
    : null;

  const roundStatus = roundState?.status || 'scheduled';
  const currentStep = !hasLockedLang ? 2 : !selectedRound ? 3 : 4;

  const isSelectedRoundRunning =
    Boolean(selectedRound) &&
    roundState?.roundNo === selectedRound &&
    (roundStatus === 'running' || roundStatus === 'paused');

  return (
    <motion.section
      className="screen waiting-stage"
      id="s-waiting"
      role="tabpanel"
      aria-labelledby="t-waiting"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="waiting-scene">
        <div className="waiting-astro-top" aria-hidden="true" />
        <CoderStationArt />

        <div className="waiting-content">
          <div className="waiting-header">
            <div className="waiting-eyebrow">[ HACKATHON ARENA ]</div>
            <h1 className="waiting-title">Waiting Room</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {!hasLockedLang
                ? 'Step 2: Choose and lock your programming language.'
                : !selectedRound
                ? 'Step 3: Select which round you want to enter.'
                : 'Step 4: Waiting for the organizer to start the round.'}
            </p>
          </div>

          {/* Stepper: 1 Login (done) -> 2 Language -> 3 Select Round -> 4 Waiting for Organizer -> 5 Arena */}
          <div className="waiting-stepper" aria-label="Progress">
            {[
              { n: 1, label: 'Login' },
              { n: 2, label: 'Select Language' },
              { n: 3, label: 'Select Round' },
              { n: 4, label: 'Waiting for Organizer' },
              { n: 5, label: 'In Arena' },
            ].map((step, idx) => {
              const done = step.n < currentStep;
              const active = step.n === currentStep;
              return (
                <div key={step.n} className="stepper-item-wrap">
                  {idx > 0 && <div className={`stepper-line ${done || active ? 'lit' : ''}`} />}
                  <div className={`stepper-node ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
                    <span className="stepper-circle">{done ? '✓' : step.n}</span>
                    <span className="stepper-label">{step.label}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ONE-BY-ONE PHASES */}
          <div className="waiting-phase-slot">
            <AnimatePresence mode="wait">
              {!hasLockedLang ? (
                /* STEP 2: User selects language themselves (none pre-selected) */
                <motion.div
                  key="step-2-language"
                  className="card waiting-focus-card"
                  initial={{ opacity: 0, y: 14, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -14, scale: 0.97 }}
                  transition={{ duration: 0.28 }}
                >
                  <div className="label">&lt;/&gt; Step 2 · Select Your Language</div>
                  <p className="muted" style={{ margin: '4px 0 14px' }}>
                    Choose one language for your squad. Once locked, it cannot be changed.
                  </p>

                  <div className="lang-grid" role="radiogroup" aria-label="Programming language">
                    {LANGUAGES.map((lang, idx) => {
                      const isSelected = pickedLang === lang.id;
                      return (
                        <motion.button
                          key={lang.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={lockBusy}
                          onClick={() => setPickedLang(lang.id)}
                          className={`lang-card ${isSelected ? 'selected' : ''}`}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.06, duration: 0.25 }}
                          whileHover={{ y: -3, scale: 1.015 }}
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
                        </motion.button>
                      );
                    })}
                  </div>

                  <motion.button
                    type="button"
                    className="primary"
                    style={{ width: '100%', marginTop: 18 }}
                    disabled={!pickedLang || lockBusy}
                    whileHover={pickedLang ? { scale: 1.01 } : undefined}
                    whileTap={pickedLang ? { scale: 0.985 } : undefined}
                    onClick={handleConfirmLanguage}
                  >
                    {lockBusy
                      ? `🔒 Locking ${LANGUAGE_MAP[pickedLang]?.name}…`
                      : pickedLang
                      ? `🔒 Lock ${LANGUAGE_MAP[pickedLang]?.name} & Continue`
                      : 'Select a language to continue'}
                  </motion.button>

                  {lockErr ? (
                    <div className="err" role="alert" style={{ marginTop: 10 }}>
                      {lockErr}
                    </div>
                  ) : null}
                </motion.div>
              ) : !selectedRound ? (
                /* STEP 3: User selects Round 1 or Round 2 themselves (neither pre-selected, no status spoilers) */
                <motion.div
                  key="step-3-round"
                  className="card waiting-focus-card"
                  initial={{ opacity: 0, y: 14, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -14, scale: 0.97 }}
                  transition={{ duration: 0.28 }}
                >
                  <div className="waiting-organizer-banner">
                    <div>
                      <div className="label">Step 3 · Choose Round</div>
                      <h2 style={{ margin: '4px 0 0' }}>Select which round to enter</h2>
                    </div>
                    <span className="lang-locked-pill">🔒 {lockedLang?.name}</span>
                  </div>

                  <div className="round-options-grid" role="radiogroup" aria-label="Select round">
                    {[
                      {
                        no: 1,
                        label: 'Round 01',
                        title: 'Hull Breach',
                        desc: '60 min · Programming Fundamentals debugging challenges',
                      },
                      {
                        no: 2,
                        label: 'Round 02',
                        title: 'Core Meltdown',
                        desc: '60 min · Object-Oriented Programming debugging challenges',
                      },
                    ].map((r) => {
                      const active = draftRound === r.no;
                      return (
                        <motion.button
                          key={r.no}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setDraftRound(r.no)}
                          className={`round-opt-card ${active ? 'active' : ''}`}
                          style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text)' }}
                          whileHover={{ y: -2, scale: 1.01 }}
                          whileTap={{ scale: 0.985 }}
                        >
                          <div className="round-opt-head">
                            <span className="label">{r.label}</span>
                            <span className="round-opt-badge">{active ? 'Selected' : 'Choose'}</span>
                          </div>
                          <h3>{r.title}</h3>
                          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                            {r.desc}
                          </p>
                        </motion.button>
                      );
                    })}
                  </div>

                  <motion.button
                    type="button"
                    className="primary"
                    style={{ width: '100%', marginTop: 18 }}
                    disabled={!draftRound}
                    whileHover={draftRound ? { scale: 1.01 } : undefined}
                    whileTap={draftRound ? { scale: 0.985 } : undefined}
                    onClick={handleConfirmRound}
                  >
                    {draftRound ? `Continue to Round 0${draftRound} →` : 'Select a round to continue'}
                  </motion.button>
                </motion.div>
              ) : (
                /* STEP 4: Waiting for Organizer to start the selected round */
                <motion.div
                  key="step-4-waiting-organizer"
                  className="card waiting-focus-card"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.28 }}
                >
                  <div className="waiting-organizer-banner">
                    <span className="lang-locked-pill">
                      🔒 {lockedLang?.name} · Round 0{selectedRound}
                    </span>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => {
                        setDraftRound(null);
                        onSelectRound(null);
                      }}
                    >
                      ← Change round
                    </button>
                  </div>

                  <div className="gate-center" style={{ padding: '22px 12px' }}>
                    {!isSelectedRoundRunning && roundStatus !== 'ended' && (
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

                    <div className="signal-icon" style={{ marginBottom: 12 }} aria-hidden="true">
                      ((•))
                    </div>

                    {roundStatus === 'intermission' ? (
                      <>
                        <h2 style={{ fontSize: '1.4rem', margin: '0 0 6px' }}>
                          Waiting for Organizer · Break in Progress
                        </h2>
                        <div className="timer" style={{ margin: '6px 0' }}>
                          {fmtTime(remainingSeconds)}
                        </div>
                        <p className="muted" style={{ margin: 0, maxWidth: 480 }}>
                          Round 0{selectedRound} will begin once the organizer starts it.
                        </p>
                      </>
                    ) : roundStatus === 'ended' ? (
                      <>
                        <h2 style={{ fontSize: '1.4rem', margin: '0 0 6px' }}>Event Completed</h2>
                        <p className="muted" style={{ margin: '0 0 14px', maxWidth: 480 }}>
                          Submissions are closed. View final standings on the Leaderboard.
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
                    ) : (
                      <>
                        <h2 style={{ fontSize: '1.45rem', margin: '0 0 6px' }}>
                          Waiting for Organizer
                        </h2>
                        <p className="muted" style={{ margin: 0, maxWidth: 500 }}>
                          Waiting for the organizer to start <strong>Round 0{selectedRound}</strong>. You will enter
                          the Arena automatically as soon as it starts.
                        </p>
                      </>
                    )}

                    {roundError ? (
                      <div className="admin-alert error" style={{ width: '100%', maxWidth: 540, marginTop: 18 }}>
                        {roundError}
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="waiting-bottom-bar">
            <span className="waiting-meta-pill">
              👥 Squad: <strong>{team?.name || '—'}</strong>
            </span>
            <span className={`waiting-meta-pill ${hasLockedLang ? 'ready' : ''}`}>
              <span className="pulse-dot" aria-hidden="true" />
              {!hasLockedLang
                ? 'Step 2: Select Language'
                : !selectedRound
                ? `Step 3: Select Round · ${lockedLang?.name}`
                : `Step 4: Waiting for Round 0${selectedRound} · ${lockedLang?.name}`}
            </span>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
