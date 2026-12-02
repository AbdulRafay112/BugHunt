'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';

export default function LoginScreen({ onTeamLogin }) {
  const router = useRouter();
  const [role, setRole] = useState('team');
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [staffId, setStaffId] = useState('');
  const [staffPass, setStaffPass] = useState('');
  const [staffErr, setStaffErr] = useState('');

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
                <strong>Languages:</strong> C++, Python, or Java (locked in Waiting Room).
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

          <motion.div
            className="card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.38 }}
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
                    {loginBusy ? 'Signing in…' : 'Enter waiting room'}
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
        </div>
      </div>
    </motion.section>
  );
}
