'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { ApiError, adminApi } from '@/lib/api';
import { readServerClock, syncServerClock } from '@/lib/serverClock';
import { LANGUAGE_MAP, ROUND_MINUTES, fmtRepairTime, fmtTime } from '@/lib/gameData';
import SignalTransmission from './SignalTransmission';
import '@/app/admin.css';

function dateMs(value) {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function fmtTimestamp(value) {
  const ms = dateMs(value);
  if (ms === null) return '—';
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function fmtRelativeAge(value, nowMs) {
  const ms = dateMs(value);
  if (ms === null || nowMs === null) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ${diffMin % 60}m ago`;
}

function statusMeta(status) {
  switch (status) {
    case 'running':
      return { label: 'LIVE · RUNNING', tone: 'ok' };
    case 'paused':
      return { label: 'PAUSED', tone: 'warn' };
    case 'intermission':
      return { label: 'INTERMISSION', tone: 'cyan' };
    case 'ended':
      return { label: 'ENDED', tone: 'bad' };
    case 'scheduled':
    default:
      return { label: 'STANDBY', tone: '' };
  }
}

function actionLabel(action) {
  switch (action) {
    case 'start':
      return { text: 'Round Start', tone: 'ok' };
    case 'pause':
      return { text: 'Round Pause', tone: 'warn' };
    case 'resume':
      return { text: 'Round Resume', tone: 'cyan' };
    case 'extend':
      return { text: 'Round Extend', tone: 'cyan' };
    case 'extend-break':
      return { text: 'Break Extended', tone: 'cyan' };
    case 'end':
      return { text: 'Round End', tone: 'warn' };
    case 'replace_code':
      return { text: 'Code Replaced', tone: 'bad' };
    case 'session_release':
      return { text: 'Session Released', tone: 'warn' };
    case 'disqualification':
      return { text: 'Team disqualified', tone: 'bad' };
    case 'team_restore':
      return { text: 'Team restored', tone: 'ok' };
    case 'announcement':
      return { text: 'Announcement', tone: 'ok' };
    case 'judge_retry':
      return { text: 'Judging retried', tone: 'cyan' };
    default:
      return { text: action || 'Event', tone: '' };
  }
}

const ROUND_TITLES = {
  1: { name: 'Round 01 · Hull Breach Triage', subtitle: '60 minutes · 20 repairs · 50 marks' },
  2: { name: 'Round 02 · Core Meltdown', subtitle: '75 minutes · 10 repairs · 50 marks' },
};

export default function AdminControlRoom() {
  const [authChecked, setAuthChecked] = useState(false);
  const [organizer, setOrganizer] = useState(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [overview, setOverview] = useState(null);
  const [overviewDisconnected, setOverviewDisconnected] = useState(false);
  const [roundSync, setRoundSync] = useState(null);
  const [, setClockTick] = useState(0);
  const roundState = roundSync?.round;
  const lastSyncedAt = roundSync ? new Date(roundSync.clock.epochMs) : null;
  const syncRound = useCallback((round) => {
    const clock = syncServerClock(round?.serverTime);
    if (clock) setRoundSync(current =>
      current && current.clock.epochMs > clock.epochMs ? current : { round, clock });
  }, []);

  const [teams, setTeams] = useState([]);
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [teamsError, setTeamsError] = useState('');
  const [teamSearch, setTeamSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState('all');

  const [judgeErrors, setJudgeErrors] = useState([]);
  const [judgeErrorsErr, setJudgeErrorsErr] = useState('');
  const [activity, setActivity] = useState([]);
  const [activityErr, setActivityErr] = useState('');

  const [extendByRound, setExtendByRound] = useState({ 1: '5', 2: '5' });
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);

  const [globalMsg, setGlobalMsg] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [releaseModal, setReleaseModal] = useState(null);
  const [releaseReason, setReleaseReason] = useState('');
  const [replaceModal, setReplaceModal] = useState(null);
  const [replaceReason, setReplaceReason] = useState('');
  const [replaceStepConfirm, setReplaceStepConfirm] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [oneTimeCode, setOneTimeCode] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleUnauthorized = useCallback(() => {
    setOrganizer(null);
    setGlobalMsg(null);
    setConfirmModal(null);
    setReleaseModal(null);
    setReplaceModal(null);
  }, []);

  const loadAll = useCallback(
    async ({ showSpinner = false } = {}) => {
      if (showSpinner) setTeamsLoading(true);
      const [ovRes, roundRes, teamsRes, errRes, actRes] = await Promise.allSettled([
        adminApi.overview().then((value) => {
          syncRound(value?.round);
          return value;
        }),
        adminApi.currentRound().then(syncRound),
        adminApi.teams(),
        adminApi.judgeErrors(),
        adminApi.activity(),
      ]);

      const rejected401 = [ovRes, roundRes, teamsRes, errRes, actRes].find(
        (r) => r.status === 'rejected' && r.reason instanceof ApiError && r.reason.status === 401
      );
      if (rejected401) {
        handleUnauthorized();
        return;
      }

      if (ovRes.status === 'fulfilled' && ovRes.value) {
        setOverview(ovRes.value);
        setOverviewDisconnected(false);
      } else {
        setOverviewDisconnected(true);
      }

      if (teamsRes.status === 'fulfilled') {
        const list = Array.isArray(teamsRes.value) ? teamsRes.value : teamsRes.value?.teams || [];
        setTeams(list);
        setTeamsError('');
      } else {
        setTeamsError(teamsRes.reason?.message || 'Could not load teams.');
      }
      setTeamsLoading(false);

      if (errRes.status === 'fulfilled') {
        setJudgeErrors(Array.isArray(errRes.value) ? errRes.value : []);
        setJudgeErrorsErr('');
      } else {
        setJudgeErrorsErr(errRes.reason?.message || 'Could not load judge errors.');
      }

      if (actRes.status === 'fulfilled') {
        setActivity(Array.isArray(actRes.value) ? actRes.value : []);
        setActivityErr('');
      } else {
        setActivityErr(actRes.reason?.message || 'Could not load recent activity.');
      }

    },
    [handleUnauthorized, syncRound]
  );

  // Verify organizer session on mount via GET /api/admin/me
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await adminApi.me();
        if (!cancelled && session?.username) {
          setOrganizer(session.username);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof ApiError && err.status === 401)) {
          setLoginError(err?.message || 'Unable to verify organizer session.');
        }
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll dashboard telemetry every 5s when authenticated and tab is visible
  useEffect(() => {
    if (!organizer) return;
    loadAll({ showSpinner: true });

    const intervalId = setInterval(() => {
      if (!document.hidden) loadAll();
    }, 5000);

    const onVisibility = () => {
      if (!document.hidden) loadAll();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [organizer, loadAll]);

  useEffect(() => {
    if (!organizer) return;
    const id = setInterval(() => setClockTick(tick => tick + 1), 250);
    return () => clearInterval(id);
  }, [organizer]);

  async function handleLoginSubmit(e) {
    e.preventDefault();
    if (loginBusy) return;
    setLoginError('');
    const cleanUser = loginUsername.trim().toLowerCase();
    if (!cleanUser || !loginPassword) {
      setLoginError('Enter your organizer username and password.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await adminApi.login(cleanUser, loginPassword);
      setOrganizer(res.username);
      setLoginPassword('');
      setGlobalMsg({
        text: `Signed in as ${res.username}. Telemetry synchronized.`,
        type: 'success',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setLoginError(err.message || 'Too many sign-in attempts. Try again in a minute.');
      } else if (err instanceof ApiError && err.status === 401) {
        setLoginError(err.message || 'Check your organizer username and password.');
      } else {
        setLoginError(err?.message || 'Sign-in failed.');
      }
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await adminApi.logout();
    } catch {}
    handleUnauthorized();
  }

  async function executeRoundConfirmation() {
    if (!confirmModal) return;
    setBusyAction(true);
    try {
      if (confirmModal.kind === 'announcement') {
        const sent = await adminApi.sendAnnouncement(confirmModal.message);
        setAnnouncementDraft('');
        setGlobalMsg({
          text: `Announcement #${sent.id} broadcast to all teams.`,
          type: 'success',
        });
        setConfirmModal(null);
        await loadAll();
      } else if (confirmModal.kind === 'judge-retry') {
        const { requeued } = await adminApi.retryJudgeErrors();
        setGlobalMsg({ text: `${requeued} failed judging receipts returned to the queue.`, type: 'success' });
        setConfirmModal(null);
        await loadAll();
      } else if (confirmModal.kind === 'restore') {
        await adminApi.restoreTeam(confirmModal.team.id, confirmModal.reason.trim());
        setGlobalMsg({ text: `${confirmModal.team.name} was restored and can sign in again.`, type: 'success' });
        setConfirmModal(null);
        await loadAll();
      } else if (confirmModal.kind === 'disqualify') {
        await adminApi.disqualifyTeam(confirmModal.team.id, confirmModal.reason.trim());
        setGlobalMsg({ text: `${confirmModal.team.name} was disqualified.`, type: 'success' });
        setConfirmModal(null);
        await loadAll();
      } else {
        const updated = await adminApi.roundAction(
          confirmModal.roundNo,
          confirmModal.action,
          confirmModal.body
        );
        syncRound(updated);
        setGlobalMsg({
          text: `${confirmModal.title} — executed.`,
          type: 'success',
        });
        setConfirmModal(null);
        await loadAll();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        await loadAll();
        setGlobalMsg({
          text: `Conflict (409): ${err.message} — Dashboard refreshed; verify state before retrying.`,
          type: 'error',
        });
      } else {
        setGlobalMsg({
          text: `${confirmModal.title} failed: ${err?.message || 'Unknown error'}`,
          type: 'error',
        });
      }
      setConfirmModal(null);
    } finally {
      setBusyAction(false);
    }
  }

  function requestRoundAction(roundNo, action) {
    const earlyStart = roundNo === 2 && action === 'start' && roundState?.status === 'intermission';
    const labelMap = {
      start: earlyStart ? 'End the break and start Round 2 now?' : `Start Round ${roundNo} (${ROUND_MINUTES[roundNo]} minutes)?`,
      pause: `Pause Round ${roundNo} and freeze submission intake?`,
      resume: `Resume Round ${roundNo} and adjust deadline by paused duration?`,
      end: `End Round ${roundNo} for everyone?`,
    };
    const detailMap = {
      start:
        roundNo === 2
          ? 'Round 2 opens for every eligible team with a full 75 minutes.'
          : 'All connected teams in the Waiting Room will immediately enter the Arena.',
      pause: 'Teams can edit drafts, but submissions are blocked until you resume.',
      resume: 'Countdown resumes from the paused remaining time.',
      end: roundNo === 1
        ? 'Submissions close now and the 15-minute break begins. Saved work and scores are kept.'
        : 'Submissions close now and the competition ends. Saved work and scores are kept.',
    };
    setConfirmModal({
      kind: 'round',
      roundNo,
      action,
      body: earlyStart ? { skipIntermission: true } : undefined,
      title: labelMap[action],
      detail: detailMap[action],
    });
  }

  function requestRoundExtend(roundNo) {
    const minutes = Number(extendByRound[roundNo]);
    const extendingBreak = roundNo === 2 && roundState?.status === 'intermission';
    const deadline = extendingBreak ? roundState.intermissionEndsAt : roundState?.endsAt;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60 || !deadline) {
      setGlobalMsg({
        text: 'Enter a whole number from 1 to 60 minutes for the active round or break.',
        type: 'error',
      });
      return;
    }
    setConfirmModal({
      kind: 'round',
      roundNo,
      action: extendingBreak ? 'extend-break' : 'extend',
      body: { minutes, expectedEndsAt: deadline },
      title: `Extend ${extendingBreak ? 'the break' : `Round ${roundNo}`} by ${minutes} minutes?`,
      detail: `Current deadline ${fmtTimestamp(deadline)}.`,
    });
  }

  async function handleReleaseSessionSubmit(e) {
    e.preventDefault();
    if (!releaseModal || busyAction) return;
    const cleanReason = releaseReason.trim();
    if (!cleanReason || cleanReason.length > 300) return;

    setBusyAction(true);
    try {
      await adminApi.releaseSession(releaseModal.id, releaseModal.sessionId, cleanReason);
      setGlobalMsg({
        text: `Active session released for ${releaseModal.name}. Code, language, and progress preserved.`,
        type: 'success',
      });
      setReleaseModal(null);
      setReleaseReason('');
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        await loadAll();
        setGlobalMsg({
          text: `Session conflict (409): ${err.message}`,
          type: 'error',
        });
      } else {
        setGlobalMsg({
          text: `Could not release session: ${err?.message || 'Request failed'}`,
          type: 'error',
        });
      }
      setReleaseModal(null);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleReplaceCodeSubmit(e) {
    e.preventDefault();
    if (!replaceModal || busyAction) return;
    const cleanReason = replaceReason.trim();
    if (!cleanReason || cleanReason.length > 300) return;
    if (!replaceStepConfirm) {
      setReplaceStepConfirm(true);
      return;
    }

    setBusyAction(true);
    try {
      const result = await adminApi.replaceCode(
        Number(replaceModal.id),
        Number(replaceModal.codeVersion || 1),
        cleanReason
      );
      if (!result?.accessCode) {
        throw new Error('The API did not return the replacement access code.');
      }
      setOneTimeCode({
        teamName: result.team?.name || replaceModal.name,
        code: result.accessCode,
      });
      setCopiedCode(false);
      setReplaceModal(null);
      setReplaceReason('');
      setReplaceStepConfirm(false);
      await loadAll();
      setGlobalMsg({
        text: `Access code replaced for ${result.team?.name || replaceModal.name}. Copy and share it privately.`,
        type: 'success',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        await loadAll();
        setGlobalMsg({
          text: `Code conflict (409): ${err.message}`,
          type: 'error',
        });
      } else {
        setGlobalMsg({
          text: `Could not replace code: ${err?.message || 'Request failed'}`,
          type: 'error',
        });
      }
      setReplaceModal(null);
      setReplaceStepConfirm(false);
    } finally {
      setBusyAction(false);
    }
  }

  function handleAnnouncementSubmit(e) {
    e.preventDefault();
    const trimmed = announcementDraft.trim();
    if (!trimmed || announcementDraft.length > 500 || sendingAnnouncement) return;
    setConfirmModal({
      kind: 'announcement',
      message: trimmed,
      title: 'Broadcast announcement to all teams?',
      detail: `Preview: "${trimmed}"`,
    });
  }

  // Server-synced countdown calculation
  const serverNowMs = readServerClock(roundSync?.clock);
  let remainingSeconds = null;
  let totalWindowSeconds = (ROUND_MINUTES[roundState?.roundNo] ?? 60) * 60;
  if (roundState) {
    if (roundState.status === 'running' && roundState.endsAt) {
      const startMs = dateMs(roundState.startedAt);
      const endMs = dateMs(roundState.endsAt);
      if (endMs !== null) {
        remainingSeconds = Math.max(0, Math.ceil((endMs - serverNowMs) / 1000));
        if (startMs !== null && endMs > startMs) {
          totalWindowSeconds = Math.max(60, Math.floor((endMs - startMs) / 1000));
        }
      }
    } else if (roundState.status === 'paused' && roundState.endsAt && roundState.pausedAt) {
      const startMs = dateMs(roundState.startedAt);
      const endMs = dateMs(roundState.endsAt);
      const pauseMs = dateMs(roundState.pausedAt);
      if (endMs !== null && pauseMs !== null) {
        remainingSeconds = Math.max(0, Math.ceil((endMs - pauseMs) / 1000));
        if (startMs !== null && endMs > startMs) {
          totalWindowSeconds = Math.max(60, Math.floor((endMs - startMs) / 1000));
        }
      }
    } else if (roundState.status === 'intermission' && roundState.intermissionEndsAt) {
      const breakEndMs = dateMs(roundState.intermissionEndsAt);
      if (breakEndMs !== null) {
        remainingSeconds = Math.max(0, Math.ceil((breakEndMs - serverNowMs) / 1000));
        totalWindowSeconds = 15 * 60;
      }
    } else if (roundState.status === 'ended') {
      remainingSeconds = 0;
    }
  }

  const countdownDisplay =
    remainingSeconds === null
      ? '--:--'
      : remainingSeconds >= 3600
      ? fmtRepairTime(remainingSeconds)
      : fmtTime(remainingSeconds);

  const timeProgressPct =
    remainingSeconds === null
      ? 0
      : Math.min(100, Math.max(0, (remainingSeconds / totalWindowSeconds) * 100));

  const currentRoundMeta = statusMeta(roundState?.status);
  const teamNameById = useMemo(() => {
    const map = new Map();
    for (const t of teams) map.set(t.id, t.name);
    return map;
  }, [teams]);

  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return teams.filter((t) => {
      if (sessionFilter === 'active' && !t.sessionId) return false;
      if (sessionFilter === 'offline' && t.sessionId) return false;
      if (!q) return true;
      return (
        String(t.name || '').toLowerCase().includes(q) ||
        String(t.language || '').toLowerCase().includes(q) ||
        String(t.id).includes(q)
      );
    });
  }, [teams, teamSearch, sessionFilter]);

  const totalTeamsCount = overview?.teams ?? teams.length;
  const activeTeamsCount =
    overview?.activeTeams ?? teams.filter((t) => Boolean(t.sessionId)).length;
  const activeRatioPct =
    totalTeamsCount > 0 ? Math.min(100, Math.round((activeTeamsCount / totalTeamsCount) * 100)) : 0;

  const health = overview?.health || {};
  const judgeConnected = health.worker === 'online' && health.judge0 === 'reachable';
  const oldestQueuedMs = dateMs(overview?.oldestQueuedAt);
  const queueDelayed = oldestQueuedMs !== null && serverNowMs !== null && serverNowMs - oldestQueuedMs >= 60_000;
  const judgingIncident = overview && !overviewDisconnected && (!judgeConnected || queueDelayed || overview.recentErrors > 0);
  const workerTone = health.worker === 'online' ? 'ok' : 'bad';
  const judgeTone =
    health.judge0 === 'reachable'
      ? 'cyan'
      : health.judge0 === 'unreachable'
      ? 'bad'
      : 'warn';

  const charCount = announcementDraft.length;
  const charTone = charCount > 500 ? 'over' : charCount >= 420 ? 'near' : '';

  if (!authChecked || !organizer) {
    return (
      <div className="signal-app organizer-sign-in" data-palette="ice">
        <div className="page signal-page">
          <header className="signal-header">
            <div className="signal-brand"><span aria-hidden="true">✳</span> Bug Hunt</div>
            <Link className="organizer-team-link" href="/">← Team check-in</Link>
          </header>
          <main className="signal-check-in" data-check-in-step="0">
            <SignalTransmission
              channel="Organizer uplink"
              title="Mission"
              accent="control."
              copy="Sign in to manage competition rounds, team access, and announcements."
              readout="Organizer channel"
            />
            <div className="signal-console">
              <p className="signal-eyebrow">Event staff</p>
              <h2>Organizer sign-in</h2>
              <p className="signal-support">Enter the credentials for your organizer account.</p>
              <form onSubmit={handleLoginSubmit}>
                <label className="signal-field">
                  Organizer username
                  <input autoComplete="username" placeholder="e.g. event-lead" maxLength={40}
                    value={loginUsername} disabled={!authChecked || loginBusy}
                    onChange={event => setLoginUsername(event.target.value)} required />
                </label>
                <label className="signal-field">
                  Password
                  <input type="password" autoComplete="current-password" placeholder="Organizer password" maxLength={256}
                    value={loginPassword} disabled={!authChecked || loginBusy}
                    onChange={event => setLoginPassword(event.target.value)} required />
                </label>
                {loginError && <p className="signal-error" role="alert">{loginError}</p>}
                <button type="submit" className="signal-primary" disabled={!authChecked || loginBusy}>
                  {!authChecked ? 'Checking session…' : loginBusy ? 'Signing in…' : 'Open control room'}
                  <span aria-hidden="true">↗</span>
                </button>
              </form>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="signal-app esports-admin" data-palette="ice">
      <div className="esports-grid-bg" aria-hidden="true" />

      <header className="hud-topbar">
        <div className="signal-brand"><span aria-hidden="true">✳</span> Bug Hunt <small>Control room</small></div>

        <div className="hud-topbar-right">
              <div className="hud-health-strip" aria-label="Infrastructure status">
                <span className={`hud-pill ${overviewDisconnected ? 'bad' : 'ok'}`}>
                  <span className={`hud-dot ${overviewDisconnected ? '' : 'pulse'}`} />
                  {overviewDisconnected ? 'DISCONNECTED' : 'TELEMETRY LIVE'}
                </span>
                <span className={`hud-pill ${workerTone}`}>
                  <span className="hud-dot" />
                  Worker: {health.worker || 'unknown'}
                </span>
                <span className={`hud-pill ${judgeTone}`}>
                  <span className="hud-dot" />
                  Judge0: {health.judge0 || 'unknown'}
                </span>
              </div>

              <span className="hud-pill cyan">Lead: {organizer}</span>

              <button
                type="button"
                className="hud-btn sm"
                onClick={() => loadAll()}
                title="Refresh telemetry"
              >
                ↻ Sync
              </button>
              <button type="button" className="hud-btn sm danger" onClick={handleLogout}>
                Sign out
              </button>
        </div>
      </header>

      <main className="hud-shell">
          <div className="hud-page-heading">
            <h1>Competition control room</h1>
            <nav className="hud-section-nav" aria-label="Control room sections">
              <a href="#manage-rounds">Rounds</a>
              <a href="#manage-teams">Teams</a>
              <a href="#monitor-judging">Judge &amp; activity</a>
              <a href="#organizer-broadcast">Broadcast</a>
              <Link href="/projector" target="_blank" rel="noopener">Projector standings</Link>
            </nav>
          </div>
          {overviewDisconnected && (
            <div className="hud-banner error" role="alert">
              <span>
                <strong>Disconnected from overview telemetry.</strong> The live overview request
                failed. Verify API connectivity and organizer session before mutating round state.
              </span>
              <button type="button" className="hud-btn sm danger" onClick={() => loadAll()}>
                Retry connection
              </button>
            </div>
          )}
          {judgingIncident && roundState?.status === 'running' && (
            <div className="hud-banner error" role="alert">
              <span><strong>{!judgeConnected ? 'Judging is disconnected.' : 'Judging needs attention.'}</strong>{' '}
                Check the queue and pause the round if teams are waiting on verdicts.</span>
              <button type="button" className="hud-btn sm warn" disabled={busyAction}
                onClick={() => requestRoundAction(roundState.roundNo, 'pause')}>Pause round</button>
            </div>
          )}

          <AnimatePresence>
            {globalMsg && (
              <motion.div
                key={globalMsg.text}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className={`hud-banner ${globalMsg.type || ''}`}
                role="status"
                aria-live="polite"
              >
                <span>{globalMsg.text}</span>
                <button
                  type="button"
                  className="hud-btn sm"
                  onClick={() => setGlobalMsg(null)}
                  aria-label="Dismiss status message"
                >
                  ✕
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {oneTimeCode && (
              <motion.section
                className="hud-code-vault"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <div>
                  <div className="hud-eyebrow" style={{ color: 'var(--hud-emerald)' }}>
                    One-time credential vault · Share privately
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: 6 }}>
                    Replacement access code for {oneTimeCode.teamName}
                  </div>
                  <div className="hud-code-value">{oneTimeCode.code}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="hud-btn success"
                    onClick={async () => {
                      await navigator.clipboard.writeText(oneTimeCode.code);
                      setCopiedCode(true);
                    }}
                  >
                    {copiedCode ? '✓ Copied privately' : 'Copy access code'}
                  </button>
                  <button
                    type="button"
                    className="hud-btn"
                    onClick={() => setOneTimeCode(null)}
                  >
                    Dismiss
                  </button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* 4 Overview KPI Cards */}
          <section className="hud-overview-grid" aria-label="Competition overview">
            <div className="hud-kpi">
              <div className="hud-kpi-top">
                <span className="hud-kpi-label">Registered Teams</span>
              </div>
              <div className="hud-kpi-val">{totalTeamsCount ?? '—'}</div>
              <div className="hud-kpi-sub">
                R1: {overview?.questions?.['1'] ?? 0} Qs · R2: {overview?.questions?.['2'] ?? 0} Qs
              </div>
            </div>

            <div className="hud-kpi accent-emerald">
              <div className="hud-kpi-top">
                <span className="hud-kpi-label">Active Teams</span>
                <span className="hud-pill ok">{activeRatioPct}% online</span>
              </div>
              <div className="hud-kpi-val">{activeTeamsCount ?? '—'}</div>
              <div className="hud-progress-track" aria-hidden="true">
                <div className="hud-progress-fill" style={{ width: `${activeRatioPct}%` }} />
              </div>
            </div>

            <div className="hud-kpi accent-amber">
              <div className="hud-kpi-top">
                <span className="hud-kpi-label">Submissions Queue</span>
                <span
                  className={`hud-pill ${
                    (overview?.recentErrors ?? 0) > 0 ? 'bad' : 'ok'
                  }`}
                >
                  {overview?.recentErrors ?? 0} errors in 15 min
                </span>
              </div>
              <div className="hud-kpi-val">
                {overview ? `${overview.queued ?? 0} / ${overview.running ?? 0}` : '—'}
              </div>
              <div className="hud-kpi-sub">
                Queued / Running
                {overview?.oldestQueuedAt
                  ? ` · Oldest ${fmtRelativeAge(overview.oldestQueuedAt, serverNowMs)}`
                  : ''}
              </div>
            </div>

            <div className="hud-kpi accent-cyan">
              <div className="hud-kpi-top">
                <span className="hud-kpi-label">Current Round</span>
                <span className={`hud-pill ${currentRoundMeta.tone}`}>
                  {currentRoundMeta.label}
                </span>
              </div>
              <div className="hud-kpi-val">
                {roundState?.roundNo ? `Round 0${roundState.roundNo}` : '—'}
              </div>
              <div className="hud-kpi-sub">
                {lastSyncedAt
                  ? `Synced ${lastSyncedAt.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}`
                  : 'Syncing…'}
              </div>
            </div>
          </section>

          {/* Countdown Timer HUD */}
          <section className="hud-clock-card" id="manage-rounds" aria-label="Server synchronized round timer">
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="hud-eyebrow" style={{ margin: 0 }}>
                  Match clock
                </span>
                <span className={`hud-pill ${currentRoundMeta.tone}`}>
                  <span
                    className={`hud-dot ${roundState?.status === 'running' ? 'pulse' : ''}`}
                  />
                  {currentRoundMeta.label}
                </span>
              </div>

              <div
                className={`hud-timer-digits ${roundState?.status || ''} ${
                  roundState?.status === 'running' &&
                  remainingSeconds !== null &&
                  remainingSeconds <= 300
                    ? 'low'
                    : ''
                }`}
              >
                {countdownDisplay}
              </div>

              <div className="hud-progress-track" style={{ height: 7 }}>
                <div className="hud-progress-fill" style={{ width: `${timeProgressPct}%` }} />
              </div>
            </div>

            <div className="hud-clock-meta">
              <div className="hud-meta-box">
                <span>Started At</span>
                <strong>{fmtTimestamp(roundState?.startedAt)}</strong>
              </div>
              <div className="hud-meta-box">
                <span>Ends At</span>
                <strong>{fmtTimestamp(roundState?.endsAt)}</strong>
              </div>
              <div className="hud-meta-box">
                <span>Paused At</span>
                <strong>{fmtTimestamp(roundState?.pausedAt)}</strong>
              </div>
              <div className="hud-meta-box">
                <span>Intermission Ends</span>
                <strong>{fmtTimestamp(roundState?.intermissionEndsAt)}</strong>
              </div>
            </div>
          </section>

          {/* Round 1 and Round 2 Management Cards */}
          {roundState?.roundNo === 2 && roundState.status === 'ended' && (
            <div className="hud-banner" role="status">
              <span><strong>Competition complete.</strong> The final results are saved. Use a fresh rehearsal to run both rounds again.</span>
            </div>
          )}
          <section className="hud-rounds-grid" aria-label="Round management">
            {[1, 2].map((rNo) => {
              const isCurrent = roundState?.roundNo === rNo;
              const effectiveStatus = isCurrent
                ? roundState?.status
                : rNo === 1 && roundState?.roundNo === 2
                ? 'ended'
                : 'scheduled';
              const meta = statusMeta(effectiveStatus);
              const qCount = overview?.questions?.[String(rNo)] ?? 0;

              const onBreak = isCurrent && rNo === 2 && roundState?.status === 'intermission';
              const canStart = isCurrent && (roundState?.status === 'scheduled' || onBreak) &&
                (overview ? qCount > 0 : !onBreak);
              const canPause = isCurrent && roundState?.status === 'running';
              const canResume = isCurrent && roundState?.status === 'paused';
              const canExtend =
                onBreak || (isCurrent && (canPause || canResume) && Boolean(roundState?.endsAt));

              return (
                <div
                  key={rNo}
                  className={`hud-panel hud-round-card ${isCurrent ? 'active' : ''}`}
                >
                  <div className="hud-panel-head" style={{ marginBottom: 0 }}>
                    <div>
                      <div className="hud-eyebrow">Match Phase 0{rNo}</div>
                      <h2 className="hud-panel-title">{ROUND_TITLES[rNo].name}</h2>
                      <p className="admin-note" style={{ margin: '4px 0 0' }}>
                        {ROUND_TITLES[rNo].subtitle}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className={`hud-pill ${qCount > 0 ? 'cyan' : 'warn'}`}>
                        {qCount} Qs loaded
                      </span>
                      <span className={`hud-pill ${meta.tone}`}>{meta.label}</span>
                    </div>
                  </div>

                  <div className="hud-round-actions">
                    <button
                      type="button"
                      className="hud-btn success"
                      disabled={!canStart}
                      onClick={() => requestRoundAction(rNo, 'start')}
                    >
                      {onBreak ? 'Start Round 2 now' : `▶ Start Round ${rNo}`}
                    </button>
                    <button
                      type="button"
                      className="hud-btn warn"
                      disabled={!canPause}
                      onClick={() => requestRoundAction(rNo, 'pause')}
                    >
                      ❚❚ Pause
                    </button>
                    <button
                      type="button"
                      className="hud-btn primary"
                      disabled={!canResume}
                      onClick={() => requestRoundAction(rNo, 'resume')}
                    >
                      ▶ Resume
                    </button>
                    <button
                      type="button"
                      className="hud-btn danger"
                      disabled={!(canPause || canResume) || busyAction}
                      onClick={() => requestRoundAction(rNo, 'end')}
                    >
                      End Round {rNo}
                    </button>
                  </div>

                  <div className="hud-extend-row">
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.8rem',
                        color: 'var(--hud-muted)',
                      }}
                    >
                      {onBreak ? 'Add to break (1–60m)' : 'Extend (1–60m)'}
                      <input
                        className="hud-extend-input"
                        type="number"
                        min={1}
                        max={60}
                        value={extendByRound[rNo]}
                        disabled={!canExtend}
                        onChange={(e) =>
                          setExtendByRound((prev) => ({ ...prev, [rNo]: e.target.value }))
                        }
                      />
                    </label>
                    <div className="hud-presets">
                      {[5, 10, 15].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className="hud-btn sm"
                          disabled={!canExtend}
                          onClick={() =>
                            setExtendByRound((prev) => ({ ...prev, [rNo]: String(preset) }))
                          }
                        >
                          +{preset}m
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="hud-btn sm primary"
                      disabled={!canExtend}
                      onClick={() => requestRoundExtend(rNo)}
                    >
                      {onBreak ? 'Extend break' : 'Extend'}
                    </button>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Team Management Table */}
          <section className="hud-panel" id="manage-teams" aria-label="Team roster management">
            <div className="hud-panel-head">
              <div>
                <h2 className="hud-panel-title">Team roster</h2>
              </div>
              <button
                type="button"
                className="hud-btn sm"
                onClick={() => loadAll()}
                disabled={teamsLoading}
              >
                ↻ Refresh Roster
              </button>
            </div>

            <div className="hud-toolbar">
              <div className="hud-search-group">
                <input
                  type="search"
                  className="hud-input hud-search-input"
                  placeholder="Search team name, language, or ID…"
                  aria-label="Search teams"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                />
                <div className="hud-filter-tabs" role="group" aria-label="Session filter">
                  {[
                    ['all', 'All'],
                    ['active', 'Active'],
                    ['offline', 'Offline'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`hud-filter-tab ${sessionFilter === id ? 'active' : ''}`}
                      onClick={() => setSessionFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="hud-kpi-sub">
                Showing {filteredTeams.length} of {teams.length} teams
              </span>
            </div>

            <div className="hud-table-wrap" role="region" aria-label="Registered teams and session controls" tabIndex={0}>
              <table className="hud-table">
                <thead>
                  <tr>
                    <th scope="col">Team</th>
                    <th scope="col">Language</th>
                    <th scope="col">Session status</th>
                    <th scope="col">Code version</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {teamsLoading && teams.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--hud-muted)' }}>
                        Loading squad roster…
                      </td>
                    </tr>
                  ) : teamsError ? (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--hud-rose)' }}>
                        Could not load teams: {teamsError}
                      </td>
                    </tr>
                  ) : filteredTeams.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--hud-muted)' }}>
                        No teams match the current search or filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTeams.map((t) => {
                      const hasSession = Boolean(t.sessionId);
                      const langLabel = t.language
                        ? LANGUAGE_MAP[t.language]?.name || t.language
                        : 'Not chosen';
                      return (
                        <tr key={t.id}>
                          <th scope="row">
                            <div style={{ fontWeight: 700 }}>{t.name}</div>
                            <div
                              style={{
                                fontSize: '0.74rem',
                                fontFamily: 'var(--mono)',
                                color: 'var(--hud-muted)',
                              }}
                            >
                              ID #{t.id}
                            </div>
                          </th>
                          <td>
                            <span className="hud-lang-tag">{langLabel}</span>
                          </td>
                          <td>
                            {t.disqualifiedAt ? (
                              <span className="hud-pill bad">Disqualified · Round {t.disqualifiedRoundNo}</span>
                            ) : hasSession ? (
                              <div style={{ display: 'grid', gap: 3 }}>
                                <span className="hud-pill ok" style={{ width: 'fit-content' }}>
                                  <span className="hud-dot pulse" />
                                  Active
                                </span>
                                <span
                                  style={{
                                    fontSize: '0.74rem',
                                    fontFamily: 'var(--mono)',
                                    color: 'var(--hud-muted)',
                                  }}
                                >
                                  Exp {fmtTimestamp(t.sessionExpiresAt)} · {t.sessionId.slice(0, 8)}
                                </span>
                              </div>
                            ) : (
                              <span className="hud-pill">Offline</span>
                            )}
                            {!t.disqualifiedAt && t.tabSwitches === 1 && (
                              <div className="muted">1 tab-switch warning</div>
                            )}
                          </td>
                          <td>
                            <span style={{ fontFamily: 'var(--mono)', fontWeight: 600 }}>
                              v{t.codeVersion ?? 1}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="hud-btn sm warn"
                                disabled={!hasSession}
                                title={
                                  hasSession
                                    ? 'Release active session lock'
                                    : 'No active session to release'
                                }
                                onClick={() => {
                                  setReleaseModal(t);
                                  setReleaseReason('');
                                }}
                              >
                                Release Session
                              </button>
                              <button
                                type="button"
                                className="hud-btn sm danger"
                                onClick={() => {
                                  setReplaceModal(t);
                                  setReplaceReason('');
                                  setReplaceStepConfirm(false);
                                }}
                              >
                                Replace Code
                              </button>
                              {t.canRestore ? <button type="button" className="hud-btn sm primary"
                                onClick={() => setConfirmModal({ kind: 'restore', team: t, reason: '',
                                  title: `Restore ${t.name}?`, detail: 'The team can sign in with its current access code. Scores and saved work stay in place. Active tab-switch strikes reset.' })}>
                                Restore Team
                              </button> : <button type="button" className="hud-btn sm danger" disabled={Boolean(t.disqualifiedAt)}
                                onClick={() => setConfirmModal({ kind: 'disqualify', team: t, reason: '',
                                  title: `Disqualify ${t.name}?`, detail: 'This ends the team session and removes it from ranked standings.' })}>
                                Disqualify
                              </button>}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Judge Errors & Recent Activity Timeline */}
          <section className="hud-two-col">
            <div className="hud-panel" id="monitor-judging" aria-label="Judge errors monitoring">
              <div className="hud-panel-head">
                <div>
                  <div className="hud-eyebrow">Execution Telemetry</div>
                  <h2 className="hud-panel-title">Judge errors</h2>
                </div>
                <span className={`hud-pill ${judgeErrors.length > 0 ? 'bad' : 'ok'}`}>
                  {judgeErrors.length} Internal Errors
                </span>
              </div>

              {judgeErrors.length > 0 && (
                <button type="button" className="hud-btn sm warn" disabled={busyAction || !judgeConnected || overviewDisconnected}
                  onClick={() => setConfirmModal({ kind: 'judge-retry', title: 'Retry failed judging receipts?',
                    detail: 'All internal errors will be requeued with their original code and submission times.' })}>
                  Retry failed judging
                </button>
              )}
              {judgeErrorsErr ? (
                <div className="hud-banner error">{judgeErrorsErr}</div>
              ) : judgeErrors.length === 0 ? (
                <div className="hud-banner success">
                  All clear — no internal Judge0 errors recorded.
                </div>
              ) : (
                <div className="hud-scroll-list">
                  {judgeErrors.map((errItem) => (
                    <div key={errItem.submissionId} className="hud-error-item">
                      <div className="hud-error-top">
                        <strong style={{ fontFamily: 'var(--mono)', color: '#ffdce5' }}>
                          Receipt #{errItem.submissionId} · {errItem.teamName}
                        </strong>
                        <span className="hud-pill bad">
                          {LANGUAGE_MAP[errItem.language]?.name || errItem.language}
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontSize: '0.78rem',
                          fontFamily: 'var(--mono)',
                          color: 'var(--hud-muted)',
                        }}
                      >
                        <span>
                          Challenge #{errItem.challengeId} · Team #{errItem.teamId}
                        </span>
                        <span>
                          {fmtTimestamp(errItem.submittedAt)} (
                          {fmtRelativeAge(errItem.submittedAt, serverNowMs)})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="hud-panel" aria-label="Recent organizer activity timeline">
              <div className="hud-panel-head">
                <div>
                  <div className="hud-eyebrow">Audit Stream · Latest 50</div>
                  <h2 className="hud-panel-title">Recent activity</h2>
                </div>
                <span className="hud-pill cyan">{activity.length} Events</span>
              </div>

              {activityErr ? (
                <div className="hud-banner error">{activityErr}</div>
              ) : activity.length === 0 ? (
                <p className="admin-note" style={{ margin: 0 }}>
                  No organizer events recorded yet.
                </p>
              ) : (
                <div className="hud-timeline">
                  {activity.map((entry) => {
                    const badge = actionLabel(entry.action);
                    const targetTeam = entry.teamId
                      ? teamNameById.get(entry.teamId) || `Team #${entry.teamId}`
                      : null;
                    return (
                      <div key={entry.id} className="hud-timeline-item">
                        <div className="hud-timeline-head">
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span className={`hud-pill ${badge.tone}`}>{badge.text}</span>
                            {entry.roundNo ? (
                              <span className="hud-pill">Round {entry.roundNo}</span>
                            ) : null}
                            {targetTeam ? <span className="hud-pill">{targetTeam}</span> : null}
                          </div>
                          <span
                            style={{
                              fontSize: '0.75rem',
                              fontFamily: 'var(--mono)',
                              color: 'var(--hud-muted)',
                            }}
                          >
                            {fmtTimestamp(entry.createdAt)} ·{' '}
                            {fmtRelativeAge(entry.createdAt, serverNowMs)}
                          </span>
                        </div>
                        {entry.message && (
                          <div style={{ fontSize: '0.86rem', color: 'var(--hud-text)', lineHeight: 1.45 }}>
                            {entry.message}
                          </div>
                        )}
                        <div
                          style={{
                            fontSize: '0.74rem',
                            fontFamily: 'var(--mono)',
                            color: 'var(--hud-muted)',
                          }}
                        >
                          By: {entry.organizer || 'Legacy / System'}
                          {entry.endsAt ? ` · Deadline: ${fmtTimestamp(entry.endsAt)}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Announcement Composer with Live Preview & Character Counter */}
          <section className="hud-panel" id="organizer-broadcast" aria-label="Announcement composer">
            <div className="hud-panel-head">
              <div>
                <div className="hud-eyebrow">Fleet Broadcast</div>
                <h2 className="hud-panel-title">Send a broadcast</h2>
              </div>
              <span className={`hud-char-counter ${charTone}`}>{charCount} / 500 chars</span>
            </div>

            <form className="hud-announce-grid" onSubmit={handleAnnouncementSubmit}>
              <div style={{ display: 'grid', gap: 10 }}>
                <label className="hud-field">
                  Broadcast message (plain text, max 500 characters)
                  <textarea
                    className="hud-textarea"
                    maxLength={500}
                    placeholder="e.g. Round 1 ends in 10 minutes. Save your drafts and submit final fixes."
                    value={announcementDraft}
                    onChange={(e) => setAnnouncementDraft(e.target.value)}
                  />
                </label>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span className="admin-note" style={{ margin: 0 }}>
                    Teams receive updates in the Waiting Room &amp; Arena notification bell within 5s.
                  </span>
                  <button
                    type="submit"
                    className="hud-btn primary"
                    disabled={
                      !announcementDraft.trim() ||
                      announcementDraft.length > 500 ||
                      sendingAnnouncement
                    }
                  >
                    Preview &amp; Send Broadcast →
                  </button>
                </div>
              </div>

              <div className="hud-announce-preview" aria-label="Message preview">
                <div>
                  <div className="hud-eyebrow">Team message preview</div>
                  <div className="hud-preview-bubble">
                    {announcementDraft.trim()
                      ? announcementDraft.trim()
                      : 'Your plain-text announcement preview will appear here before sending…'}
                  </div>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.75rem',
                    fontFamily: 'var(--mono)',
                    color: 'var(--hud-muted)',
                  }}
                >
                  <span>Sender: {organizer}</span>
                  <span>Rendered as plain text</span>
                </div>
              </div>
            </form>
          </section>
      </main>

      {/* Confirmation dialog for round & announcement actions */}
      <AnimatePresence>
        {confirmModal && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="modal-card"
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
            >
              <div className="hud-eyebrow">Confirm organizer action</div>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{confirmModal.title}</h2>
              {confirmModal.detail && (
                <p className="admin-note" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                  {confirmModal.detail}
                </p>
              )}
              {['disqualify', 'restore'].includes(confirmModal.kind) && (
                <label className="hud-field">{confirmModal.kind === 'restore' ? 'Reason for restoring team' : 'Reason for disqualification'}
                  <textarea className="hud-textarea" rows={3} maxLength={300} value={confirmModal.reason}
                    onChange={event => setConfirmModal({ ...confirmModal, reason: event.target.value })} />
                </label>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  className="hud-btn"
                  disabled={busyAction}
                  onClick={() => setConfirmModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="hud-btn primary"
                  disabled={busyAction || (['disqualify', 'restore'].includes(confirmModal.kind) && !confirmModal.reason.trim())}
                  onClick={executeRoundConfirmation}
                >
                  {busyAction ? 'Executing…' : 'Confirm'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Release session dialog */}
      <AnimatePresence>
        {releaseModal && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.form
              className="modal-card"
              role="dialog"
              aria-modal="true"
              onSubmit={handleReleaseSessionSubmit}
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
            >
              <div className="hud-eyebrow" style={{ color: 'var(--hud-amber)' }}>
                Release active session
              </div>
              <h2 style={{ margin: 0 }}>{releaseModal.name}</h2>
              <p className="admin-note" style={{ margin: 0 }}>
                Clears the active browser lock so the team can sign back in with their existing
                code. Drafts, language, submissions, and progress remain intact.
              </p>

              <label className="hud-field">
                Reason (required, max 300 chars)
                <input
                  className="hud-input"
                  type="text"
                  maxLength={300}
                  placeholder="e.g. Workstation browser closed unexpectedly"
                  value={releaseReason}
                  disabled={busyAction}
                  onChange={(e) => setReleaseReason(e.target.value)}
                  required
                />
              </label>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['Workstation crashed', 'Browser closed without sign-out'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="hud-btn sm"
                    disabled={busyAction}
                    onClick={() => setReleaseReason(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  className="hud-btn"
                  disabled={busyAction}
                  onClick={() => setReleaseModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="hud-btn warn"
                  disabled={!releaseReason.trim() || busyAction}
                >
                  {busyAction ? 'Releasing…' : 'Release Session'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Replace team access code dialog */}
      <AnimatePresence>
        {replaceModal && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.form
              className="modal-card"
              role="dialog"
              aria-modal="true"
              onSubmit={handleReplaceCodeSubmit}
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
            >
              <div className="hud-eyebrow" style={{ color: 'var(--hud-rose)' }}>
                Replace access code (v{replaceModal.codeVersion ?? 1})
              </div>
              <h2 style={{ margin: 0 }}>{replaceModal.name}</h2>
              <p className="admin-note" style={{ margin: 0 }}>
                All active devices for this team will be signed out immediately. Drafts, scores,
                language, and the round clock remain intact.
              </p>

              <label className="hud-field">
                Reason for replacement (max 300 chars)
                <input
                  className="hud-input"
                  type="text"
                  maxLength={300}
                  placeholder="e.g. Lost access code on station 04"
                  value={replaceReason}
                  disabled={replaceStepConfirm || busyAction}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  required
                />
              </label>

              {replaceStepConfirm && (
                <div className="hud-banner error" style={{ margin: 0 }}>
                  Confirm code replacement for {replaceModal.name}? The old code stops working
                  immediately.
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  className="hud-btn"
                  disabled={busyAction}
                  onClick={() => {
                    setReplaceModal(null);
                    setReplaceStepConfirm(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`hud-btn ${replaceStepConfirm ? 'danger' : 'primary'}`}
                  disabled={!replaceReason.trim() || busyAction}
                >
                  {busyAction
                    ? 'Replacing…'
                    : replaceStepConfirm
                    ? 'Confirm Replacement'
                    : 'Continue'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
