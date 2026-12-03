'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { LANGUAGES, LANGUAGE_MAP, fmtTime } from '@/lib/gameData';

const steps = ['Connect', 'Language', 'Standby'];
const transmissions = [
  ['Incoming transmission', 'We’ve lost', 'contact.', 'A courier has gone silent. Connect your team and stand by for diagnostics.'],
  ['Signal acquired', 'Connection', 'established.', 'Choose the language your team will use to read and repair the courier’s systems.'],
  ['Mission control', 'Stand by', 'for launch.', 'The courier is still within reach. Watch for the signal from mission control.'],
];

export default function SignalCheckIn({
  team, restoring, round, roundError, remaining, onLogin, onLockLanguage, onEnterArena,
}) {
  const step = !team ? 0 : team.language ? 2 : 1;
  const [channel, title, accent, copy] = transmissions[step];
  const [language, setLanguage] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [scan, setScan] = useState(0);
  const stepHeading = useRef(null);
  const previousStep = useRef(step);
  const roundNo = round?.roundNo ?? 1;
  const running = round?.status === 'running';
  const intermission = round?.status === 'intermission';
  const finished = roundNo === 2 && round?.status === 'ended';
  const status = roundError ? 'Reconnecting' : {
    running: 'Arena open', paused: 'Paused', intermission: 'Intermission', ended: 'Complete',
  }[round?.status] ?? (round ? 'Awaiting start' : 'Checking round status');

  useEffect(() => {
    if (previousStep.current !== step) {
      stepHeading.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  async function submit(event, work) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    try {
      await work(data);
    } catch (error) {
      setFailure({ step, message: error.message || 'Connection interrupted. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  const failureMessage = failure?.step === step ? failure.message : '';
  const heading = step === 0 ? 'Connect team' : step === 1 ? 'Choose your language'
    : intermission ? 'Round 1 complete' : finished ? 'Mission complete'
      : running ? `Round ${roundNo} is open` : round?.status === 'paused'
        ? `Round ${roundNo} is paused` : `Waiting for Round ${roundNo}`;

  return (
    <section className="signal-check-in" data-check-in-step={step} aria-label="Team check-in">
      <div className="signal-transmission">
        <div className="signal-art" aria-hidden="true">
          <div />
          <span key={step} className="signal-comet" />
        </div>
        <motion.div key={step} className="signal-story" initial={{ opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }}>
          <p className="signal-eyebrow">{channel}</p>
          <h1>{title}<br /><em>{accent}</em></h1>
          <p>{copy}</p>
        </motion.div>
        <div className="signal-readout" aria-hidden="true">
          <span key={step} className="signal-bars"><i /><i /><i /><i /><i /></span>
          Courier signal · {['Weak', 'Acquired', 'Stable'][step]}
        </div>
      </div>

      <div className="signal-console">
        <ol className="signal-steps" aria-label="Check-in progress">
          {steps.map((label, index) => (
            <li key={label} aria-current={index === step ? 'step' : undefined} data-complete={index < step}>{label}</li>
          ))}
        </ol>
        <motion.div key={step} initial={{ opacity: 0, x: 9 }} animate={{ opacity: 1, x: 0 }}>
          {step === 2 && <p className="signal-chip" role="status">{status}</p>}
          <h2 ref={stepHeading} tabIndex={-1}>{heading}</h2>
          {step === 0 && <p className="signal-support">Enter your registered team name and access code.</p>}
          {step === 1 && <p className="signal-support">This choice applies to your whole team and locks when confirmed.</p>}

          {step === 0 && <form onSubmit={event => submit(event, data => onLogin(data.get('teamName'), data.get('accessCode')))}>
            <label className="signal-field">Team name
              <input name="teamName" autoComplete="username" maxLength={100} placeholder="e.g. Nova Squad" required />
            </label>
            <label className="signal-field">Access code
              <input name="accessCode" type="password" autoComplete="current-password" maxLength={256} required />
            </label>
            {failureMessage && <p className="signal-error" role="alert">{failureMessage}</p>}
            <button className="signal-primary" disabled={busy || restoring}>
              {restoring ? 'Checking session…' : busy ? 'Connecting…' : 'Connect team'} <span aria-hidden="true">↗</span>
            </button>
            <details className="signal-intel"><summary>Event rules</summary><p>Choose one language for your team. Round 1 opens when organizers start it.</p></details>
          </form>}

          {step === 1 && <form onSubmit={event => submit(event, () => onLockLanguage(language))}>
            <fieldset className="signal-options" aria-label="Programming language" disabled={busy}>
              {LANGUAGES.map(item => (
                <label className="signal-option" key={item.id}>
                  <span className="signal-lang-mark" aria-hidden="true">{item.badge}</span>
                  <span><strong>{item.name}</strong><small>{item.description}</small></span>
                  <input type="radio" name="language" value={item.id} checked={language === item.id}
                    onChange={event => setLanguage(event.target.value)} required />
                </label>
              ))}
            </fieldset>
            {failureMessage && <p className="signal-error" role="alert">{failureMessage}</p>}
            <button className="signal-primary" disabled={!language || busy}>{busy ? 'Confirming…' : 'Confirm language'}</button>
          </form>}

          {step === 2 && <>
            <p className="signal-support">
              {intermission ? `Round 2 opens after the break. Time remaining ${fmtTime(remaining)}.`
                : finished ? 'Your team’s competition rounds have ended.'
                  : running ? 'Your team is cleared to enter the arena.'
                    : 'Mission control will open the round for every team at the same time.'}
            </p>
            <div className="signal-bay">
              <span key={scan} className="signal-bay-scan" aria-hidden="true" />
              <span className="signal-bay-beacon" aria-hidden="true">✦</span>
              <span>{running ? 'Launch bay open' : 'Crew cleared · Launch bay sealed'}</span>
              <button className="signal-replay-scan" type="button" onClick={() => setScan(value => value + 1)}>
                Replay scan
              </button>
            </div>
            <details className="signal-intel"><summary>Incoming mission briefing</summary>
              <p>Look for boundary cases in the diagnostics. On the courier, trace what each system receives, what it changes, and what it returns.</p>
              <ul><li>Life Support. Check the reading before using it.</li><li>Navigation. A short route still has to be safe.</li><li>Thrusters. Check the limits of each engine.</li></ul>
            </details>
            <dl className="signal-telemetry">
              <div><dt>Team</dt><dd>{team.name}</dd></div>
              <div><dt>Language</dt><dd>{LANGUAGE_MAP[team.language]?.name ?? team.language}</dd></div>
            </dl>
            {roundError && <p className="signal-error" role="status">{roundError}</p>}
            {running && <button className="signal-primary" type="button" onClick={onEnterArena}>Enter arena</button>}
          </>}
        </motion.div>
      </div>
    </section>
  );
}
