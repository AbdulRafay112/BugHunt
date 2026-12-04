'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ApiError, adminApi } from '@/lib/api';
import { LANGUAGES, LANGUAGE_MAP, fmtTime } from '@/lib/gameData';

const steps = ['01 Sign in', '02 Language', '03 Standby'];
const transmissions = [
  ['Incoming transmission', 'We’ve lost', 'contact.', 'A courier has gone silent. Connect your team and stand by for diagnostics.'],
  ['Team verified', 'Set your', 'loadout.', 'Pick the language your crew will use to diagnose and repair the ship.'],
  ['Signal acquired', 'Hold for', 'launch.', 'Your crew is checked in. Mission control will open Round 1.'],
];

const SPHERE_POINTS = Array.from({ length: 420 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 420;
  const a = i * 2.39996;
  const r = Math.sqrt(1 - y * y);
  return [r * Math.cos(a), y, r * Math.sin(a)];
});

export default function SignalCheckIn({
  team, restoring, round, roundError, remaining, onLogin, onLockLanguage, onEnterArena,
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const step = !team ? 0 : team.language ? 2 : 1;
  const [loginMode, setLoginMode] = useState('team');

  const roundNo = round?.roundNo ?? 1;
  const running = round?.status === 'running';
  const intermission = round?.status === 'intermission';
  const finished = roundNo === 2 && round?.status === 'ended';

  const [channel, title, accent, copy] =
    step === 0 && loginMode === 'staff'
      ? ['Organizer uplink', 'Mission', 'control.', 'Authorized event staff can sign in here to manage rounds, team access, and fleet broadcasts.']
      : step === 2 && running
      ? [`Round ${roundNo} online`, 'Signal', 'found.', 'Diagnostics are ready. Your crew has clearance to begin.']
      : transmissions[step];

  const [language, setLanguage] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [scan, setScan] = useState(0);
  const stepHeading = useRef(null);
  const previousStep = useRef(step);
  const orbitCanvasRef = useRef(null);
  const orbitStateRef = useRef({ step, running, pulse: 0 });

  const status = roundError ? 'Reconnecting' : {
    running: 'Round open', paused: 'Paused', intermission: 'Intermission', ended: 'Complete',
  }[round?.status] ?? (round ? 'Standby' : 'Checking round status');

  useEffect(() => {
    orbitStateRef.current.step = step;
    orbitStateRef.current.running = running;
    if (previousStep.current !== step) {
      orbitStateRef.current.pulse = 1;
      stepHeading.current?.focus();
      previousStep.current = step;
    }
  }, [step, running]);

  // 3D Fibonacci sphere & courier orbital canvas from aoun_html.zip
  useEffect(() => {
    const canvas = orbitCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let last = 0;
    let energy = step / 2;
    let frameId = 0;

    function size() {
      const bounds = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = bounds.width;
      height = bounds.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    const observer = new ResizeObserver(size);
    observer.observe(canvas);
    size();

    function draw(ms) {
      frameId = requestAnimationFrame(draw);
      if (ms - last < 30 || !width || !height) return;
      last = ms;
      const t = reduceMotion ? 0 : ms / 1000;
      const cur = orbitStateRef.current;
      energy += (cur.step / 2 - energy) * 0.08;
      cur.pulse *= 0.94;

      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.67;
      const cy = height * 0.52;
      const r = Math.min(width * 0.31, height * 0.35);

      const appEl = canvas.closest('.signal-app');
      const accentColor = appEl
        ? getComputedStyle(appEl).getPropertyValue('--signal-accent').trim() || '#d9b4ff'
        : '#d9b4ff';

      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.7);
      glow.addColorStop(0, 'rgba(179, 136, 255, 0.22)');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      for (let x = 18; x < width; x += 30) {
        for (let y = 18; y < height; y += 30) {
          ctx.fillStyle = 'rgba(175, 155, 220, 0.16)';
          ctx.fillRect(x, y, 1, 1);
        }
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.35);
      for (let j = 0; j < 3; j += 1) {
        ctx.beginPath();
        ctx.ellipse(0, 0, r * (1.27 + j * 0.2), r * (0.58 + j * 0.11), j * 0.12, 0, Math.PI * 2);
        ctx.strokeStyle = j === 0 ? 'rgba(217, 180, 255, 0.42)' : 'rgba(165, 145, 200, 0.25)';
        ctx.setLineDash(j === 1 ? [2, 6] : []);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(217, 180, 255, 0.28)';
      ctx.stroke();

      const offset = 0.4 + cur.step * 0.82 + (cur.running ? 0.55 : 0);
      const a = offset + energy * 0.26 + Math.sin(t * 0.83) * 0.13;
      const x = Math.cos(a) * r * 1.47;
      const y = Math.sin(a) * r * 0.68;

      if (cur.pulse > 0.05 && !reduceMotion) {
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.47, r * 0.68, 0, a - 0.62 * (1 - cur.pulse), a + 0.19);
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = cur.pulse * 0.55;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1;
      }

      ctx.beginPath();
      ctx.arc(x, y, 4 + cur.pulse * 2, 0, Math.PI * 2);
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = 16;
      ctx.fillStyle = accentColor;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.arc(
        x,
        y,
        9 + cur.pulse * 11 + (cur.step === 2 ? Math.sin(t * 2) * 2 : 0),
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.45;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();

      const angle = 0.32 + energy * 0.9;
      for (const [px, py, pz] of SPHERE_POINTS) {
        const xx = px * Math.cos(angle) + pz * Math.sin(angle);
        const zz = pz * Math.cos(angle) - px * Math.sin(angle);
        if (zz < 0) continue;
        const alpha = 0.13 + zz * 0.38;
        ctx.fillStyle = `rgba(217, 180, 255, ${alpha})`;
        ctx.fillRect(cx + xx * r, cy + py * r, 1 + zz, 1 + zz);
      }
    }

    frameId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [reduceMotion, intermission]);

  async function submit(event, work) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    try {
      await work(data);
    } catch (error) {
      setFailure({ step, mode: loginMode, message: error.message || 'Connection interrupted. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleStaffLogin(usernameRaw, password) {
    const username = String(usernameRaw || '').trim().toLowerCase();
    if (!username || !password) {
      throw new Error('Enter your organizer username and password.');
    }
    try {
      await adminApi.login(username, password);
      router.push('/admin');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        throw new Error(err.message || 'Too many sign-in attempts. Try again in a minute.');
      }
      if (err instanceof ApiError && err.status === 401) {
        throw new Error(err.message || 'Check your organizer username and password.');
      }
      throw err;
    }
  }

  function handleModeSwitch(nextMode) {
    if (busy || nextMode === loginMode) return;
    setLoginMode(nextMode);
    setFailure(null);
    orbitStateRef.current.pulse = 1;
  }

  // Dedicated Intermission Break Screen matching aoun_html.zip
  if (step === 2 && intermission) {
    return (
      <motion.section
        className="signal-break-card"
        aria-label="Round 1 to Round 2 intermission"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      >
        <p className="signal-eyebrow" style={{ justifyContent: 'center' }}>Intermission</p>
        <h2>Diagnostics sent.</h2>
        <p className="signal-support" style={{ maxWidth: 460, marginInline: 'auto' }}>
          Take a breather before repairing the courier. Round 2 unlocks automatically when organizers start it after the break.
        </p>

        <div className="signal-break-clock" aria-live="polite">
          <span>{fmtTime(remaining)}</span>
          <small>EVENT BREAK</small>
        </div>

        <details className="signal-intel" open>
          <summary>Round 2 briefing</summary>
          <p>Three ship repairs in 60 minutes. Choose any system to start once Round 2 opens.</p>
          <ul>
            <li><strong>Life Support.</strong> Check the sensor before trusting the reading.</li>
            <li><strong>Navigation.</strong> The shortest route still has to be safe.</li>
            <li><strong>Thrusters.</strong> The engines have different limits.</li>
          </ul>
        </details>

        <dl className="signal-telemetry">
          <div><dt>Team</dt><dd>{team.name}</dd></div>
          <div><dt>Language</dt><dd>{LANGUAGE_MAP[team.language]?.name ?? team.language}</dd></div>
          <div><dt>Status</dt><dd>Standing by for Round 2</dd></div>
        </dl>
      </motion.section>
    );
  }

  const failureMessage =
    failure?.step === step && (step !== 0 || failure?.mode === loginMode) ? failure.message : '';
  const heading =
    step === 0
      ? loginMode === 'staff'
        ? 'Staff sign in'
        : 'Connect team'
      : step === 1
      ? 'Choose your language'
      : finished
      ? 'Mission complete'
      : running
      ? `Round ${roundNo} is open`
      : round?.status === 'paused'
      ? `Round ${roundNo} is paused`
      : `Waiting for Round ${roundNo}`;

  return (
    <section
      className="signal-check-in"
      data-check-in-step={step}
      data-launch={running ? 'true' : 'false'}
      aria-label="Team check-in"
    >
      <div className="signal-transmission">
        <div className="signal-art" aria-hidden="true">
          <div className="signal-art-backdrop" />
          <canvas ref={orbitCanvasRef} className="signal-orbit-canvas" />
          <span key={`${step}-${loginMode}`} className="signal-comet" />
        </div>
        <motion.div
          key={`${step}-${loginMode}-${running}`}
          className="signal-story"
          initial={{ opacity: 0, y: 9 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38 }}
        >
          <p className="signal-eyebrow">{channel}</p>
          <h1>{title}<br /><em>{accent}</em></h1>
          <p>{copy}</p>
        </motion.div>
        <div className="signal-readout" aria-hidden="true">
          <span key={step} className="signal-bars"><i /><i /><i /><i /><i /></span>
          {step === 0 && loginMode === 'staff'
            ? 'Organizer channel · Encrypted'
            : running
            ? `Round ${roundNo} · Signal clear`
            : step === 2
            ? `Crew verified · ${LANGUAGE_MAP[team?.language]?.name ?? team?.language} linked`
            : `Courier signal · ${['Weak', 'Acquired', 'Stable'][step]}`}
        </div>
      </div>

      <div className="signal-console">
        <ol className="signal-steps" aria-label="Check-in progress">
          {steps.map((label, index) => (
            <li key={label} aria-current={index === step ? 'step' : undefined} data-complete={index < step}>
              {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="signal-mode-switch-wrap">
            <div className="signal-mode-switch" role="tablist" aria-label="Sign-in mode">
              <button
                type="button"
                role="tab"
                aria-selected={loginMode === 'team'}
                className={`signal-mode-btn ${loginMode === 'team' ? 'active' : ''}`}
                onClick={() => handleModeSwitch('team')}
              >
                {loginMode === 'team' && (
                  <motion.span
                    layoutId="loginModeThumb"
                    className="signal-mode-thumb"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  />
                )}
                <span>Team Login</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={loginMode === 'staff'}
                className={`signal-mode-btn ${loginMode === 'staff' ? 'active' : ''}`}
                onClick={() => handleModeSwitch('staff')}
              >
                {loginMode === 'staff' && (
                  <motion.span
                    layoutId="loginModeThumb"
                    className="signal-mode-thumb"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  />
                )}
                <span>Staff Login</span>
              </button>
            </div>
          </div>
        )}

        <motion.div key={step} initial={{ opacity: 0, x: 9 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28 }}>
          {step === 2 && (
            <p className="signal-chip" role="status">
              <span className="signal-chip-dot" aria-hidden="true" />
              {status}
            </p>
          )}

          {step === 0 && (
            <AnimatePresence mode="wait">
              {loginMode === 'team' ? (
                <motion.div
                  key="team-login-tab"
                  role="tabpanel"
                  aria-label="Team login"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.22 }}
                >
                  <h2 ref={stepHeading} tabIndex={-1}>{heading}</h2>
                  <p className="signal-support">Enter your team name and access code.</p>
                  <form onSubmit={event => submit(event, data => onLogin(data.get('teamName'), data.get('accessCode')))}>
                    <label className="signal-field">Team name
                      <input name="teamName" autoComplete="username" maxLength={100} placeholder="e.g. Nova Squad" required />
                    </label>
                    <label className="signal-field">Access code
                      <input name="accessCode" type="password" autoComplete="current-password" maxLength={256} placeholder="Enter access code" required />
                    </label>
                    {failureMessage && <p className="signal-error" role="alert">{failureMessage}</p>}
                    <button className="signal-primary" disabled={busy || restoring}>
                      {restoring ? 'Checking session…' : busy ? 'Connecting…' : 'Connect team'} <span aria-hidden="true">↗</span>
                    </button>
                    <details className="signal-intel">
                      <summary>Event rules</summary>
                      <p>Pick one language for your team. Round 1 (5 diagnostic challenges across Levels 1–3) opens when organizers start it.</p>
                    </details>
                  </form>
                </motion.div>
              ) : (
                <motion.div
                  key="staff-login-tab"
                  role="tabpanel"
                  aria-label="Staff login"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.22 }}
                >
                  <h2 ref={stepHeading} tabIndex={-1}>{heading}</h2>
                  <p className="signal-support">Organizer credentials open the Admin Control Room.</p>
                  <form onSubmit={event => submit(event, data => handleStaffLogin(data.get('username'), data.get('password')))}>
                    <label className="signal-field">Organizer username
                      <input name="username" autoComplete="username" maxLength={40} placeholder="e.g. event-lead" required />
                    </label>
                    <label className="signal-field">Password
                      <input name="password" type="password" autoComplete="current-password" maxLength={256} placeholder="Organizer password" required />
                    </label>
                    {failureMessage && <p className="signal-error" role="alert">{failureMessage}</p>}
                    <button className="signal-primary" disabled={busy}>
                      {busy ? 'Authenticating…' : 'Open Control Room'} <span aria-hidden="true">↗</span>
                    </button>
                    <p className="signal-staff-note">
                      Organizer sessions are independent from team sessions via HTTP-only cookie.
                    </p>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          )}

          {step !== 0 && (
            <>
              <h2 ref={stepHeading} tabIndex={-1}>{heading}</h2>
              {step === 1 && <p className="signal-support">Your choice applies to the whole team and locks when confirmed.</p>}
            </>
          )}

          {step === 1 && (
            <form onSubmit={event => submit(event, () => onLockLanguage(language))}>
              <fieldset className="signal-options" aria-label="Programming language" disabled={busy}>
                {LANGUAGES.map(item => (
                  <label className="signal-option" key={item.id}>
                    <span className="signal-lang-mark" aria-hidden="true">{item.badge}</span>
                    <span><strong>{item.name}</strong><small>{item.description}</small></span>
                    <input
                      type="radio"
                      name="language"
                      value={item.id}
                      checked={language === item.id}
                      onChange={event => {
                        setLanguage(event.target.value);
                        orbitStateRef.current.pulse = 1;
                      }}
                      required
                    />
                  </label>
                ))}
              </fieldset>
              {failureMessage && <p className="signal-error" role="alert">{failureMessage}</p>}
              <button className="signal-primary" disabled={!language || busy}>
                {busy ? 'Confirming…' : language ? `Confirm ${LANGUAGE_MAP[language]?.name}` : 'Confirm language'}
              </button>
            </form>
          )}

          {step === 2 && (
            <>
              <p className="signal-support">
                {finished
                  ? 'Your team’s competition rounds have ended.'
                  : running
                  ? `Round ${roundNo} is active. Enter the Arena to begin.`
                  : 'You’re cleared to enter. Mission control will open the round for every team at the same time.'}
              </p>
              <div className="signal-bay">
                <span key={scan} className="signal-bay-scan" aria-hidden="true" />
                <span className="signal-bay-beacon" aria-hidden="true">✦</span>
                <span>{running ? 'Launch bay open' : 'Crew cleared · Launch bay sealed'}</span>
                <button className="signal-replay-scan" type="button" onClick={() => setScan(value => value + 1)}>
                  Replay scan
                </button>
              </div>
              <details className="signal-intel">
                <summary>Incoming mission briefing</summary>
                <p>Round 1 is diagnostics across Levels 1–3 (5 challenges). Look for skipped items, shared object state, and boundary cases. In Round 2, you’ll repair the 3D courier systems:</p>
                <ul>
                  <li><strong>Life Support.</strong> Check the sensor before trusting the reading.</li>
                  <li><strong>Navigation.</strong> The shortest route still has to be safe.</li>
                  <li><strong>Thrusters.</strong> The engines have different limits.</li>
                </ul>
              </details>
              <dl className="signal-telemetry">
                <div><dt>Team</dt><dd>{team.name}</dd></div>
                <div><dt>Language</dt><dd>{LANGUAGE_MAP[team.language]?.name ?? team.language}</dd></div>
                <div><dt>Round {roundNo}</dt><dd>{status}</dd></div>
              </dl>
              {roundError && <p className="signal-error" role="status">{roundError}</p>}
              {running && <button className="signal-primary" style={{ marginTop: 14 }} type="button" onClick={onEnterArena}>Enter arena <span aria-hidden="true">↗</span></button>}
            </>
          )}
        </motion.div>
      </div>
    </section>
  );
}
