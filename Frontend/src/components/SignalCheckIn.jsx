'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LANGUAGES, LANGUAGE_MAP, fmtTime } from '@/lib/gameData';
import SignalTransmission from './SignalTransmission';
import CapsuleViewport from './CapsuleViewport';

const steps = ['01 Sign in', '02 Language', '03 Standby'];
const transmissions = [
  ['Incoming transmission', 'We’ve lost', 'contact.', 'A systems cascade forced your crew into an emergency capsule. The courier has gone dark.'],
  ['Team verified', 'Set your', 'loadout.', 'Pick the language your crew will use to diagnose and repair the ship.'],
  ['Signal acquired', 'Hold for', 'launch.', 'Your crew is checked in. Mission control will open Round 1.'],
];

export default function SignalCheckIn({
  team, restoring, round, roundError, remaining, onLogin, onLockLanguage, onEnterArena,
}) {
  const reduceMotion = useReducedMotion();
  const step = !team ? 0 : team.language ? 2 : 1;

  const roundNo = round?.roundNo ?? 1;
  const running = round?.status === 'running';
  const intermission = round?.status === 'intermission';
  const finished = roundNo === 2 && round?.status === 'ended';

  const [channel, title, accent, copy] =
    step === 2 && running
      ? [`Round ${roundNo} online`, 'Signal', 'found.', 'Diagnostics are ready. Your crew has clearance to begin.']
      : transmissions[step];

  const [language, setLanguage] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [scan, setScan] = useState(0);
  const stepHeading = useRef(null);
  const previousStep = useRef(step);

  const status = roundError ? 'Reconnecting' : {
    running: 'Round open', paused: 'Paused', intermission: 'Intermission', ended: 'Complete',
  }[round?.status] ?? (round ? 'Standby' : 'Checking round status');

  useEffect(() => {
    if (previousStep.current !== step) {
      stepHeading.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  async function submit(event, work) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (step === 0 && !data.get('teamName')?.trim()) {
      setFailure({ step, message: 'Enter your team name.' });
      form.elements.teamName.focus();
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await work(data);
      if (step === 0) form.reset();
    } catch (error) {
      setFailure({ step, message: error.message || 'Connection interrupted. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  // Dedicated Intermission Break Screen matching aoun_html.zip
  if (step === 2 && intermission) {
    return (
      <motion.section
        className="signal-break-card"
        aria-label="Round 1 to Round 2 intermission"
        initial={{ opacity: 0, x: reduceMotion ? 0 : 36 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.45, ease: 'easeOut' }}
      >
        <p className="signal-eyebrow" style={{ justifyContent: 'center' }}>Intermission</p>
        <h2>The courier is in sight.</h2>
        <p className="signal-support" style={{ maxWidth: 460, marginInline: 'auto' }}>
          The capsule is following the emergency beacon. Through the glass, you can just make out the hull. Mission Control will clear you to dock when Round 2 opens.
        </p>

        <CapsuleViewport phase="approach" />

        <div className="signal-break-clock" role="timer" aria-label="Break time remaining">
          <span>{fmtTime(remaining)}</span>
          <small>EVENT BREAK</small>
        </div>

        <details className="signal-intel" open>
          <summary>Round 2 briefing</summary>
          <p>Mission Control has the courier in range. In Core Meltdown, use the repair link to fix 10 object-oriented failures and bring the ship back online. You have 75 minutes. Each accepted fix unlocks the next sector and earns 5 marks.</p>
        </details>

        <dl className="signal-telemetry">
          <div><dt>Team</dt><dd>{team.name}</dd></div>
          <div><dt>Language</dt><dd>{LANGUAGE_MAP[team.language]?.name ?? team.language}</dd></div>
          <div><dt>Status</dt><dd>Standing by for Round 2</dd></div>
        </dl>
      </motion.section>
    );
  }

  const failureMessage = failure?.step === step ? failure.message : '';
  const heading =
    step === 0
      ? 'Team sign in'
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
      <SignalTransmission
        channel={channel} title={title} accent={accent} copy={copy} signalKey={step}
        readout={step === 0 ? null : running ? `Round ${roundNo} · Signal clear`
          : step === 2 ? `Crew verified · ${LANGUAGE_MAP[team?.language]?.name ?? team?.language} linked`
          : 'Courier signal · Acquired'}
      />

      <div className="signal-console">
        {step !== 0 && <ol className="signal-steps" aria-label="Check-in progress">
          {steps.map((label, index) => (
            <li key={label} aria-current={index === step ? 'step' : undefined} data-complete={index < step}>
              {label}
            </li>
          ))}
        </ol>}

        <motion.div key={step} initial={{ opacity: 0, x: 9 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28 }}>
          {step === 2 && (
            <p className="signal-chip" role="status">
              <span className="signal-chip-dot" aria-hidden="true" />
              {status}
            </p>
          )}

          {step === 0 && (
            <>
              <h2 ref={stepHeading} tabIndex={-1}>{heading}</h2>
              <p className="signal-support">Access the Bug Hunt arena</p>
              <form autoComplete="off" aria-busy={busy} onSubmit={event => submit(event, data => onLogin(data.get('teamName').trim(), data.get('accessCode')))}>
                {failureMessage && <p id="team-login-error" className="signal-error signal-login-error" role="alert">{failureMessage}</p>}
                <label className="signal-field">Team name
                  <input name="teamName" autoComplete="off" aria-describedby={failureMessage ? 'team-login-error' : undefined}
                    maxLength={100} placeholder="Enter your team name" required />
                </label>
                <label className="signal-field">Access code
                  <input name="accessCode" type="password" autoComplete="new-password"
                    aria-describedby={failureMessage ? 'team-login-error' : undefined}
                    maxLength={256} placeholder="Enter access code" required />
                </label>
                <button className="signal-primary" disabled={busy || restoring}>
                  {restoring ? 'Checking session…' : busy ? 'Connecting…' : 'Sign in'} <span aria-hidden="true">→</span>
                </button>
              </form>
            </>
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
                      onChange={event => setLanguage(event.target.value)}
                      required
                    />
                  </label>
                ))}
              </fieldset>
              {failureMessage && <p className="signal-error" role="alert">{failureMessage}</p>}
              <button className="signal-primary" disabled={!language || busy}>
                {busy ? 'Confirming…' : 'Confirm language'}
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
                <p>Your crew is drifting in an emergency capsule. In Hull Breach Triage, debug 20 signal fragments in 60 minutes to locate the courier and recover its diagnostics. In Core Meltdown, you’ll get 75 minutes to repair the ship. Each round is worth 50 marks. Fewer wrong attempts wins a points tie.</p>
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
