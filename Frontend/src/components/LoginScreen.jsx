'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { LANGUAGES, LANGUAGE_MAP, fmtTime } from '@/lib/gameData';

export default function LoginScreen({
  team,
  roundState,
  roundError,
  remainingSeconds,
  onTeamLogin,
  onLockLanguage,
  onEnterArena,
  onOpenLeaderboard,
  onSignOut,
}) {
  const router = useRouter();
  const [role, setRole] = useState('team');
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [staffId, setStaffId] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffErr, setStaffErr] = useState('');

  const [pickedLang, setPickedLang] = useState('python');
  const [lockBusy, setLockBusy] = useState(false);
  const [lockErr, setLockErr] = useState('');

  async function handleTeamSubmit(e) {
    e.preventDefault();
    setLoginErr('');
    const cleanTeam = teamName.trim();
    const cleanCode = teamCode.trim();
    if (!cleanTeam) {
      setLoginErr('Enter your team name.');
      return;
    }
    if (!cleanCode) {
      setLoginErr('Enter your team code.');
      return;
    }
    setLoginBusy(true);
    try {
      await onTeamLogin(cleanTeam, cleanCode);
    } catch (err) {
      setLoginErr(err?.message || 'Sign-in failed. Check your team name and access code.');
    } finally {
      setLoginBusy(false);
    }
  }

  function handleStaffSubmit(e) {
    e.preventDefault();
    setStaffErr('');
    if (!staffId.trim()) {
      setStaffErr('Enter your staff ID.');
      return;
    }
    if (!staffPass) {
      setStaffErr('Enter your password.');
      return;
    }
    try {
      localStorage.setItem('bughunt.role', 'staff');
    } catch {}
    router.push('/admin');
  }

  async function handleConfirmLanguage() {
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

  const lockedLang = team?.language ? LANGUAGE_MAP[team.language] || { name: team.language } : null;
  const roundStatus = roundState?.status || 'scheduled';
  const roundNo = roundState?.roundNo || 1;
  const isRoundPlayable = roundStatus === 'running' || roundStatus === 'paused';

  return (
    <motion.section
      className="screen"
      id="s-login"
      role="tabpanel"
      aria-labelledby="t-login"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="stack">
        <motion.div
          className="hero-card"
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        >
          <div className="hero-img" aria-hidden="true" />
          <div className="hero-shade" aria-hidden="true" />
          <div className="hero-msg">
            <motion.h1
              className="hero-title"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12, duration: 0.45 }}
            >
              Bug Hunt
            </motion.h1>
            <motion.p
              className="hero-sub"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.88 }}
              transition={{ delay: 0.25, duration: 0.45 }}
            >
              Protocol Zero-G · Debug the ship before oxygen runs out
            </motion.p>
          </div>
        </motion.div>

        <div className="signin-grid">
          <motion.div
            className="card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.38 }}
          >
            <div className="label">Rules</div>
            <h2>Read before you start</h2>
            <ul className="rules">
              <li className="key">
                <strong>Zero AI.</strong> No ChatGPT, Copilot, Claude, or any AI tool.
              </li>
              <li>
                <strong>Languages:</strong> C++, Python, or Java (locked before round start).
              </li>
              <li className="wide">
                <strong>Round 01: Hull Breach</strong>
                <ul className="penalty-list">
                  <li>Duration: 60 min</li>
                  <li>10 to 12 short PF debugging questions</li>
                </ul>
              </li>
              <li className="wide">
                <strong>Round 02: Core Meltdown</strong>
                <ul className="penalty-list">
                  <li>Duration: 60 min</li>
                  <li>OOP debugging questions</li>
                </ul>
              </li>
              <li className="wide">
                <strong>Scoring:</strong> cumulative across both rounds. A submission earns points only when it passes
                all hidden cases.
              </li>
              <li className="wide">
                <strong>Penalties</strong>
                <ul className="penalty-list">
                  <li>
                    Compile error, runtime error, or failed hidden test will result in zero points for that attempt.
                  </li>
                  <li>Tab switches during the hackathon will result in disqualification.</li>
                </ul>
              </li>
            </ul>
          </motion.div>

          {/* Right Card: Sign-in OR Waiting Room (Language Picker / Loading Gate) */}
          <motion.div
            className="card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.38 }}
          >
            <AnimatePresence mode="wait">
              {/* STATE 1: Not signed in */}
              {!team ? (
                <motion.div
                  key="auth-box"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="label">Sign in</div>
                  <div className="role-switch" role="group" aria-label="Sign in as">
                    {['team', 'staff'].map((item) => {
                      const active = role === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          className={`role ${active ? 'on' : ''}`}
                          aria-pressed={active}
                          onClick={() => setRole(item)}
                        >
                          {active && (
                            <motion.span
                              layoutId="rolePillBg"
                              className="role-pill-bg"
                              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                            />
                          )}
                          {item === 'team' ? 'Team' : 'Staff'}
                        </button>
                      );
                    })}
                  </div>

                  <AnimatePresence mode="wait">
                    {role === 'team' ? (
                      <motion.form
                        key="team-form"
                        id="loginForm"
                        noValidate
                        onSubmit={handleTeamSubmit}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.22 }}
                      >
                        <h1>Enter your squad</h1>
                        <div className="row2">
                          <label>
                            Team name
                            <input
                              type="text"
                              id="teamName"
                              placeholder="e.g. QA Alpha"
                              value={teamName}
                              disabled={loginBusy}
                              onChange={(e) => setTeamName(e.target.value)}
                            />
                          </label>
                          <label>
                            Team code
                            <input
                              type="text"
                              id="teamCode"
                              placeholder="Access code"
                              value={teamCode}
                              disabled={loginBusy}
                              onChange={(e) => setTeamCode(e.target.value)}
                            />
                          </label>
                        </div>
                        <motion.button
                          whileHover={{ scale: 1.015 }}
                          whileTap={{ scale: 0.985 }}
                          className="primary"
                          type="submit"
                          disabled={loginBusy}
                        >
                          {loginBusy ? 'Signing in…' : 'Sign in & enter waiting room'}
                        </motion.button>
                        <div className="err" id="loginErr" role="alert">
                          {loginErr}
                        </div>
                      </motion.form>
                    ) : (
                      <motion.form
                        key="staff-form"
                        id="staffForm"
                        noValidate
                        onSubmit={handleStaffSubmit}
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -10 }}
                        transition={{ duration: 0.22 }}
                      >
                        <h1>Staff sign in</h1>
                        <div className="row2">
                          <label>
                            Staff ID
                            <input
                              type="text"
                              id="staffId"
                              placeholder="Staff ID"
                              value={staffId}
                              onChange={(e) => setStaffId(e.target.value)}
                            />
                          </label>
                          <label>
                            Password
                            <input
                              type="password"
                              id="staffPass"
                              placeholder="Password"
                              value={staffPass}
                              onChange={(e) => setStaffPass(e.target.value)}
                            />
                          </label>
                        </div>
                        <motion.button
                          whileHover={{ scale: 1.015 }}
                          whileTap={{ scale: 0.985 }}
                          className="primary"
                          type="submit"
                        >
                          Open admin panel
                        </motion.button>
                        <div className="err" id="staffErr" role="alert">
                          {staffErr}
                        </div>
                      </motion.form>
                    )}
                  </AnimatePresence>
                </motion.div>
              ) : !team.language ? (
                /* STATE 2: Signed in, Waiting Room Language Picker (language === null) */
                <motion.div
                  key="waiting-lang-picker"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.28 }}
                  className="waiting-inline"
                >
                  <div className="waiting-inline-head">
                    <div>
                      <div className="label">Waiting room · Language selection</div>
                      <h1 style={{ marginBottom: 4 }}>Choose your language, {team.name}</h1>
                      <p className="muted" style={{ margin: 0 }}>
                        One language per team for the whole event. Once locked in, it cannot be changed.
                      </p>
                    </div>
                    <button type="button" className="secondary-btn" onClick={onSignOut}>
                      Switch team
                    </button>
                  </div>

                  <div className="lang-grid-compact" role="radiogroup" aria-label="Programming language">
                    {LANGUAGES.map((lang) => {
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
                          whileHover={{ y: -2, scale: 1.01 }}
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

                  <div className="lang-lock-footer">
                    <div className="lock-warning">
                      <span>⚠️</span>
                      <span>
                        Locking in <strong>{LANGUAGE_MAP[pickedLang]?.name}</strong> is permanent for this squad.
                      </span>
                    </div>
                    <motion.button
                      type="button"
                      className="primary"
                      disabled={lockBusy}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={handleConfirmLanguage}
                    >
                      {lockBusy
                        ? `Locking ${LANGUAGE_MAP[pickedLang]?.name}…`
                        : `Lock in ${LANGUAGE_MAP[pickedLang]?.name}`}
                    </motion.button>
                  </div>
                  {lockErr ? (
                    <div className="err" role="alert" style={{ marginTop: 8 }}>
                      {lockErr}
                    </div>
                  ) : null}
                </motion.div>
              ) : (
                /* STATE 3: Language locked in — Loading / Waiting for Organizer to start round */
                <motion.div
                  key="waiting-loading-gate"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.3 }}
                  className="waiting-gate"
                >
                  <div className="waiting-inline-head">
                    <span className="lang-locked-pill">
                      🔒 {lockedLang?.name} Locked In
                    </span>
                    <button type="button" className="secondary-btn" onClick={onSignOut}>
                      Switch team
                    </button>
                  </div>

                  <div className="gate-center">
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

                    {roundStatus === 'intermission' ? (
                      <>
                        <div className="label">Break · Intermission</div>
                        <h1 style={{ margin: '6px 0' }}>Round 2 is next</h1>
                        <div className="timer" style={{ margin: '6px 0' }}>
                          {fmtTime(remainingSeconds)}
                        </div>
                        <p className="muted" style={{ margin: 0 }}>
                          Stand by, {team.name}. The Arena unlocks automatically when organizers start Round 2.
                        </p>
                      </>
                    ) : roundStatus === 'ended' ? (
                      <>
                        <div className="label">Mission complete</div>
                        <h1 style={{ margin: '6px 0' }}>Event has ended</h1>
                        <p className="muted" style={{ margin: '0 0 14px' }}>
                          Submissions are closed. You can review your final standings on the Leaderboard.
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
                        <h1 style={{ margin: '6px 0' }}>
                          {roundStatus === 'paused' ? 'Round paused' : 'Arena unlocked!'}
                        </h1>
                        <div className="timer" style={{ margin: '6px 0' }}>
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
                        <div className="label">Waiting room · Standby</div>
                        <h1 style={{ margin: '6px 0' }}>Waiting for Round {roundNo} to start</h1>
                        <p className="muted" style={{ margin: 0 }}>
                          Squad <strong>{team.name}</strong> is locked into{' '}
                          <strong>{lockedLang?.name}</strong>. Checking organizer signal every 5 seconds…
                        </p>
                      </>
                    )}

                    {roundError ? (
                      <div className="admin-alert error" style={{ width: '100%', marginTop: 14 }}>
                        {roundError}
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}
