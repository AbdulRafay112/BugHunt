'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';

export default function LoginScreen({ onTeamLogin }) {
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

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
                </ul>
              </li>
              <li className="wide">
                <strong>Round 02: Core Meltdown</strong>
                <ul className="penalty-list">
                  <li>Duration: 60 min</li>
                  <li>Ship repair challenges after a 15-minute break</li>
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
            <div className="label">Team sign in</div>
            <motion.form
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
                    placeholder="e.g. QA Team 01"
                    value={teamName}
                    disabled={loginBusy}
                    onChange={(e) => setTeamName(e.target.value)}
                  />
                </label>
                <label>
                  Team code
                  <input
                    type="password"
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
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}
