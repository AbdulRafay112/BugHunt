'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { getApiBase } from '@/lib/config';
import { fmtTime } from '@/lib/gameData';
import SpaceBackdrop from './SpaceBackdrop';

function dateMs(value) {
  return value ? new Date(value).getTime() : null;
}

function apiError(data, status) {
  return data?.error?.message || data?.message || `Request failed (${status})`;
}

export default function AdminControlRoom() {
  const router = useRouter();
  const [checkedRole, setCheckedRole] = useState(false);
  const [allowed, setAllowed] = useState(false);

  const [roundState, setRoundState] = useState(null);
  const [teams, setTeams] = useState([]);
  const [teamsError, setTeamsError] = useState('');
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [extendMinutes, setExtendMinutes] = useState('5');

  const [connectionStatus, setConnectionStatus] = useState('Connecting…');
  const [lastUpdated, setLastUpdated] = useState('Waiting for backend');
  const [globalMsg, setGlobalMsg] = useState({
    text: 'Connecting to the organizer API…',
    type: '',
  });

  const [confirmModal, setConfirmModal] = useState(null);
  const [replaceModal, setReplaceModal] = useState(null);
  const [replaceReason, setReplaceReason] = useState('');
  const [replaceStepConfirm, setReplaceStepConfirm] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [oneTimeCode, setOneTimeCode] = useState(null);

  const request = useCallback(async (path, options = {}) => {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.body) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${getApiBase()}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });
    if (response.status === 204) return null;
    const raw = await response.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = raw;
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setGlobalMsg({
          text: 'Organizer session is not authorized. Please sign in again.',
          type: 'error',
        });
      }
      throw new Error(apiError(data, response.status));
    }
    return data;
  }, []);

  const loadRound = useCallback(async () => {
    try {
      const data = await request('/admin/rounds/current');
      setRoundState(data);
      setConnectionStatus('API connected');
      setLastUpdated(`Updated ${new Date().toLocaleTimeString()}`);
      setGlobalMsg({
        text: 'Organizer API connected. Round state is up to date.',
        type: 'success',
      });
    } catch (e) {
      setConnectionStatus('API unavailable');
      setGlobalMsg({
        text: `Could not load round state: ${e.message}. Check the organizer session and server-side API proxy.`,
        type: 'error',
      });
    }
  }, [request]);

  const loadTeams = useCallback(async () => {
    setTeamsLoading(true);
    setTeamsError('');
    try {
      const data = await request('/admin/teams');
      setTeams(Array.isArray(data) ? data : data?.teams || []);
    } catch (e) {
      setTeamsError(e.message);
    } finally {
      setTeamsLoading(false);
    }
  }, [request]);

  useEffect(() => {
    let isStaff = false;
    try {
      isStaff = localStorage.getItem('bughunt.role') === 'staff';
    } catch {}
    setAllowed(isStaff);
    setCheckedRole(true);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    loadRound();
    loadTeams();

    const intervalId = setInterval(() => {
      if (!document.hidden) loadRound();
    }, 5000);

    const onVisibility = () => {
      if (!document.hidden) loadRound();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [allowed, loadRound, loadTeams]);

  async function executeConfirmedAction() {
    if (!confirmModal) return;
    const { path, label, body } = confirmModal;
    setBusyAction(true);
    try {
      await request(path, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setGlobalMsg({ text: `${label} — completed.`, type: 'success' });
      setConfirmModal(null);
      await loadRound();
    } catch (e) {
      setGlobalMsg({ text: `${label} failed: ${e.message}`, type: 'error' });
      setConfirmModal(null);
    } finally {
      setBusyAction(false);
    }
  }

  function handleExtendClick() {
    const minutes = Number(extendMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180 || !roundState?.endsAt) {
      setGlobalMsg({
        text: 'Enter a valid extension between 1 and 180 minutes.',
        type: 'error',
      });
      return;
    }
    setConfirmModal({
      path: `/admin/rounds/${roundState.roundNo}/extend`,
      label: `Add ${minutes} minutes to Round ${roundState.roundNo}?`,
      body: { minutes, expectedEndsAt: roundState.endsAt },
    });
  }

  async function handleReplaceCodeSubmit() {
    if (!replaceModal) return;
    const cleanReason = replaceReason.trim();
    if (!cleanReason) return;
    if (!replaceStepConfirm) {
      setReplaceStepConfirm(true);
      return;
    }

    setBusyAction(true);
    try {
      const result = await request(`/admin/teams/${Number(replaceModal.id)}/replace-code`, {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: Number(replaceModal.codeVersion || 1),
          reason: cleanReason,
        }),
      });
      const code = result?.accessCode;
      if (!code) {
        throw new Error('The API did not return the one-time replacement access code.');
      }
      setOneTimeCode({
        teamName: result.team?.name || replaceModal.name,
        code,
      });
      setReplaceModal(null);
      setReplaceReason('');
      setReplaceStepConfirm(false);
      await loadTeams();
      setGlobalMsg({
        text: 'Access code replaced. The new code is shown once below; copy and share it privately.',
        type: 'success',
      });
    } catch (e) {
      setGlobalMsg({
        text: `Could not replace code: ${e.message}. If the response was lost or a 409 code_conflict occurred, refresh the roster and verify the code version before retrying.`,
        type: 'error',
      });
      if (/409|conflict/i.test(e.message)) {
        await loadTeams();
      }
      setReplaceModal(null);
      setReplaceStepConfirm(false);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleLogout() {
    try {
      await request('/admin/logout', { method: 'POST' });
    } catch {}
    try {
      localStorage.removeItem('bughunt.role');
    } catch {}
    router.push('/');
  }

  let countdownText = '—';
  if (roundState) {
    let remaining = null;
    if (roundState.status === 'running' && roundState.endsAt && roundState.serverTime) {
      remaining = Math.max(0, (dateMs(roundState.endsAt) - dateMs(roundState.serverTime)) / 1000);
    } else if (roundState.status === 'paused' && roundState.endsAt && roundState.pausedAt) {
      remaining = Math.max(0, (dateMs(roundState.endsAt) - dateMs(roundState.pausedAt)) / 1000);
    } else if (
      roundState.status === 'intermission' &&
      roundState.intermissionEndsAt &&
      roundState.serverTime
    ) {
      remaining = Math.max(
        0,
        (dateMs(roundState.intermissionEndsAt) - dateMs(roundState.serverTime)) / 1000
      );
    }
    if (remaining !== null) countdownText = fmtTime(remaining);
  }

  const term = search.trim().toLowerCase();
  const filteredTeams = teams.filter((t) =>
    String(t.name || '')
      .toLowerCase()
      .includes(term)
  );

  return (
    <>
      <SpaceBackdrop isGame />
      <div className="page">
        <header className="topbar">
          <div className="brand">
            <span>
              PRO<span>GENESIS</span>&apos;27 · Admin Control Room
            </span>
          </div>
          <nav className="tabs">
            <button className="secondary-btn" id="logoutBtn" type="button" onClick={handleLogout}>
              Log out
            </button>
          </nav>
        </header>

        <main className="admin-page">
          {!checkedRole ? null : !allowed ? (
            <motion.section
              className="card admin-guard"
              id="guard"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <h2>Organizer sign-in required</h2>
              <p className="muted">
                Please sign in through the event&apos;s staff portal. This page does not grant organizer permissions by
                itself.
              </p>
              <Link href="/" style={{ color: '#b388ff', fontWeight: 700 }}>
                Return to sign in
              </Link>
            </motion.section>
          ) : (
            <motion.section
              id="panel"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              <div className="admin-hero">
                <div>
                  <div className="label">Organizer workspace</div>
                  <h1>Bug Hunt · Control room</h1>
                  <p className="admin-sub">
                    Monitor the active round, manage event timing, review registered teams, and securely replace a
                    team&apos;s access code when required.
                  </p>
                </div>
                <div>
                  <span className="admin-status" id="connectionStatus">
                    {connectionStatus}
                  </span>
                  <p className="admin-note" id="lastUpdated">
                    {lastUpdated}
                  </p>
                </div>
              </div>

              <div
                id="globalMessage"
                className={`admin-alert ${globalMsg.type}`}
                role="status"
                aria-live="polite"
              >
                {globalMsg.text}
              </div>

              <div className="admin-kpis">
                <div className="admin-kpi">
                  <span>Current round</span>
                  <strong id="kpiRound">
                    {roundState?.roundNo ? `Round ${roundState.roundNo}` : '—'}
                  </strong>
                </div>
                <div className="admin-kpi">
                  <span>Round status</span>
                  <strong id="kpiStatus">{roundState?.status || '—'}</strong>
                </div>
                <div className="admin-kpi">
                  <span>Countdown</span>
                  <strong id="kpiCountdown">{countdownText}</strong>
                </div>
              </div>

              <div className="admin-grid">
                <section className="admin-card wide">
                  <h2>Event controls</h2>
                  <p className="admin-note">
                    The backend is authoritative for round state and timing. Start controls use the documented
                    60-minute round duration. Extend requests include the currently displayed end time to prevent
                    duplicate extensions.
                  </p>
                  <div className="admin-actions">
                    <button
                      className="primary-admin"
                      id="startRound1"
                      type="button"
                      disabled={roundState?.roundNo === 1 && roundState?.status === 'running'}
                      onClick={() =>
                        setConfirmModal({
                          path: '/admin/rounds/1/start',
                          label: 'Start Round 1 for 60 minutes?',
                        })
                      }
                    >
                      Start Round 1 · 60 min
                    </button>
                    <button
                      className="primary-admin"
                      id="startRound2"
                      type="button"
                      disabled={roundState?.roundNo === 2 && roundState?.status === 'running'}
                      onClick={() =>
                        setConfirmModal({
                          path: '/admin/rounds/2/start',
                          label:
                            'Start Round 2 for 60 minutes? Confirm the break has elapsed and Round 2 questions are loaded.',
                        })
                      }
                    >
                      Start Round 2 · 60 min
                    </button>
                    <button
                      id="pauseRound"
                      type="button"
                      disabled={!(roundState?.status === 'running' && roundState?.roundNo)}
                      onClick={() =>
                        setConfirmModal({
                          path: `/admin/rounds/${roundState?.roundNo}/pause`,
                          label: 'Pause the current round and submission intake?',
                        })
                      }
                    >
                      Pause current round
                    </button>
                    <button
                      id="resumeRound"
                      type="button"
                      disabled={!(roundState?.status === 'paused' && roundState?.roundNo)}
                      onClick={() =>
                        setConfirmModal({
                          path: `/admin/rounds/${roundState?.roundNo}/resume`,
                          label: 'Resume the paused round?',
                        })
                      }
                    >
                      Resume current round
                    </button>
                  </div>

                  <div className="admin-form-row" style={{ marginTop: 16 }}>
                    <label>
                      Extend current round (minutes)
                      <input
                        id="extendMinutes"
                        type="number"
                        min="1"
                        max="180"
                        value={extendMinutes}
                        onChange={(e) => setExtendMinutes(e.target.value)}
                      />
                    </label>
                    <button
                      id="extendRound"
                      className="admin-btn"
                      type="button"
                      disabled={
                        !(
                          roundState?.status === 'running' &&
                          roundState?.roundNo &&
                          roundState?.endsAt
                        )
                      }
                      onClick={handleExtendClick}
                    >
                      Extend time
                    </button>
                  </div>

                  <div className="admin-note" id="roundDetails" style={{ marginTop: 12 }}>
                    {roundState
                      ? `Round ${roundState.roundNo ?? '—'} · ${roundState.status ?? 'unknown'} · Started: ${
                          roundState.startedAt || 'Not started'
                        } · Ends: ${roundState.endsAt || '—'}${
                          roundState.pausedAt ? ` · Paused at: ${roundState.pausedAt}` : ''
                        }${
                          roundState.intermissionEndsAt
                            ? ` · Break ends: ${roundState.intermissionEndsAt}`
                            : ''
                        }`
                      : 'Round details will appear here after the API responds.'}
                  </div>
                </section>

                <section className="admin-card wide">
                  <h2>Registered teams</h2>
                  <div className="admin-team-actions">
                    <input
                      id="teamSearch"
                      type="search"
                      placeholder="Search team name…"
                      aria-label="Search team name"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <button className="admin-btn" id="refreshTeams" type="button" onClick={loadTeams}>
                      Refresh teams
                    </button>
                  </div>

                  <div className="admin-table-wrap" style={{ marginTop: 12 }}>
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Team</th>
                          <th>Language</th>
                          <th>Code version</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody id="teamsBody">
                        {teamsLoading ? (
                          <tr>
                            <td colSpan={4}>Loading team roster…</td>
                          </tr>
                        ) : teamsError ? (
                          <tr>
                            <td colSpan={4}>Could not load teams: {teamsError}</td>
                          </tr>
                        ) : filteredTeams.length === 0 ? (
                          <tr>
                            <td colSpan={4}>No matching teams.</td>
                          </tr>
                        ) : (
                          filteredTeams.map((t) => (
                            <tr key={t.id}>
                              <td>{t.name}</td>
                              <td>{t.language || 'Not chosen'}</td>
                              <td>{t.codeVersion ?? '—'}</td>
                              <td>
                                <button
                                  className="admin-btn"
                                  type="button"
                                  onClick={() => {
                                    setReplaceModal(t);
                                    setReplaceReason('');
                                    setReplaceStepConfirm(false);
                                  }}
                                >
                                  Replace code
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <p className="admin-note">
                    Replacing a code signs that team out on every device. Drafts, submissions, scores, language and
                    the round clock are preserved.
                  </p>
                </section>

                <section className="admin-card wide">
                  <h2>Recent organizer activity</h2>
                  <p className="admin-note">
                    The supplied API guide does not define an organizer-audit read endpoint. This panel therefore does
                    not invent or display fabricated audit records. The backend records code replacement details and
                    timestamps.
                  </p>
                </section>
              </div>

              <AnimatePresence>
                {oneTimeCode && (
                  <motion.section
                    id="oneTimeCode"
                    className="admin-code-once"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                  >
                    <div className="admin-note">
                      New access code for {oneTimeCode.teamName} — shown once. Share it privately.
                    </div>
                    <p>
                      <strong>{oneTimeCode.code}</strong>
                    </p>
                    <button
                      type="button"
                      id="copyNewCode"
                      className="admin-btn"
                      onClick={async () => {
                        await navigator.clipboard.writeText(oneTimeCode.code);
                        setGlobalMsg({
                          text: 'Replacement access code copied. Share it privately; it is not stored by this page.',
                          type: 'success',
                        });
                      }}
                    >
                      Copy access code
                    </button>
                  </motion.section>
                )}
              </AnimatePresence>
            </motion.section>
          )}
        </main>
      </div>

      {/* Confirmation dialog for round controls */}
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
              <div className="label">Confirm action</div>
              <p style={{ margin: 0, lineHeight: 1.5 }}>{confirmModal.label}</p>
              <div className="admin-actions" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setConfirmModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary-admin"
                  disabled={busyAction}
                  onClick={executeConfirmedAction}
                >
                  {busyAction ? 'Processing…' : 'Confirm'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Replace team code dialog */}
      <AnimatePresence>
        {replaceModal && (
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
              <div className="label">Replace access code</div>
              <h2 style={{ margin: 0 }}>{replaceModal.name}</h2>
              <p className="admin-note" style={{ margin: 0 }}>
                All devices for this team will be signed out. Their drafts, submissions, scores, language and round
                clock remain intact.
              </p>

              <label>
                Reason for replacement
                <input
                  type="text"
                  placeholder="e.g. Lost access on main station"
                  value={replaceReason}
                  disabled={replaceStepConfirm || busyAction}
                  onChange={(e) => setReplaceReason(e.target.value)}
                />
              </label>

              {replaceStepConfirm && (
                <div className="admin-alert error" style={{ margin: 0 }}>
                  Confirm code replacement for {replaceModal.name}? This action signs out every device for this team.
                </div>
              )}

              <div className="admin-actions" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => {
                    setReplaceModal(null);
                    setReplaceStepConfirm(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={replaceStepConfirm ? 'danger' : 'primary-admin'}
                  disabled={!replaceReason.trim() || busyAction}
                  onClick={handleReplaceCodeSubmit}
                >
                  {busyAction
                    ? 'Replacing…'
                    : replaceStepConfirm
                    ? 'Confirm replacement'
                    : 'Continue'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
