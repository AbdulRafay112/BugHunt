'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ApiError, submissionUnconfirmed, teamApi } from '@/lib/api';
import { readServerClock, syncServerClock } from '@/lib/serverClock';
import {
  LANGUAGE_MAP,
  ROUND_SECONDS,
  buildRoomsFromChallenges,
} from '@/lib/gameData';
import SpaceBackdrop from './SpaceBackdrop';
import TopBar from './TopBar';
import SignalCheckIn from './SignalCheckIn';
import RoundOneComplete from './RoundOneComplete';
import RoundTwoComplete from './RoundTwoComplete';
import ArenaScreen from './ArenaScreen';
import LeaderboardScreen from './LeaderboardScreen';
import ConfettiBurst from './ConfettiBurst';
import SignalNotice from './SignalNotice';

const LEGACY_SESSION_KEY = 'bughunt.session.v2';
const SIGN_OUT_KEY = 'bughunt.signedOut';
const PENDING_TAB_SWITCH_KEY = 'bughunt.pendingTabSwitch.v3';
const DISQUALIFICATION_KEY = 'bughunt.disqualification';
const PENDING_SUB_KEY = 'bughunt.pendingSubmission.v3';
const LOCAL_DRAFTS_KEY = 'bughunt.localDrafts.v3';
const PALETTE_KEY = 'bughunt.palette';
const READ_ANNOUNCEMENT_KEY = 'bughunt.readAnnouncementId';
const palettes = [
  ['purple', 'Deep Violet'], ['teal', 'Aurora Teal'], ['gold', 'Solar Amber'], ['ice', 'Ice Blue'],
];

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function saveTabSwitchReports(reports) {
  try {
    if (reports.length) localStorage.setItem(PENDING_TAB_SWITCH_KEY, JSON.stringify(reports));
    else localStorage.removeItem(PENDING_TAB_SWITCH_KEY);
  } catch {}
}

export default function BugHuntApp() {
  const [screen, setScreen] = useState('s-login');
  const [token, setToken] = useState(null);
  const [team, setTeam] = useState(null);
  const [restoring, setRestoring] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const palette = 'ice';
  const sessionRef = useRef(null);
  const legacySessionRef = useRef(null);

  const [roundState, setRoundState] = useState(null);
  const [tabSwitchPending, setTabSwitchPending] = useState(false);
  const [disqualification, setDisqualification] = useState('');
  const tabSwitchRef = useRef([]);
  const tabSwitchInFlightRef = useRef(false);
  const [roundOneHandoff, setRoundOneHandoff] = useState(false);
  const roundOneSignals = useRef(null);
  const roundTwoRooms = useRef([]);
  const [roundError, setRoundError] = useState('');
  const [serverClock, setServerClock] = useState(null);
  const [remaining, setRemaining] = useState(ROUND_SECONDS);

  const [summary, setSummary] = useState({
    assigned: 0,
    solved: 0,
    points: 0,
    wrongSubmissions: 0,
    tabSwitches: 0,
    penaltySeconds: 0,
  });

  const [challenges, setChallenges] = useState([]);
  const [roomIndex, setRoomIndex] = useState(0);
  const [qIdx, setQIdx] = useState(0);

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [codeValue, setCodeValue] = useState('');
  const [draftStatus, setDraftStatus] = useState('');

  const [activeVerdict, setActiveVerdict] = useState(null);
  const [recentVerdicts, setRecentVerdicts] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [cooldownDeadline, setCooldownDeadline] = useState(null);

  const [leaderboardRows, setLeaderboardRows] = useState(null);
  const [leaderboardErr, setLeaderboardErr] = useState('');

  const [mascotText, setMascotText] = useState('Hi! Find the bug in this function, then submit.');
  const [cheerCount, setCheerCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [burstKey, setBurstKey] = useState(0);

  const [popup, setPopup] = useState(null);
  const [announcement, setAnnouncement] = useState(null);
  const [readAnnouncementKey, setReadAnnouncementKey] = useState(null);
  const popupTimerRef = useRef(null);
  const draftSaveTimerRef = useRef(null);
  const verdictPollTimerRef = useRef(null);
  const prevRoundKeyRef = useRef(null);
  const prevClearedRoomsRef = useRef(new Set());
  const roundRequestSequence = useRef(0);
  const latestRoundResponse = useRef(0);

  const rooms = useMemo(() => buildRoomsFromChallenges(challenges, roundState?.roundNo), [challenges, roundState?.roundNo]);
  const curRoom = rooms[roomIndex] || null;
  const curChallenge = curRoom?.challenges?.[qIdx] || null;

  const showPopup = useCallback((text, tone = 'error') => {
    setPopup({ text, tone });
    if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
    popupTimerRef.current = setTimeout(() => {
      setPopup(null);
    }, 3000);
  }, []);

  const signOut = useCallback(
    (reasonMsg) => {
      sessionRef.current = null;
      if (window.history.state?.bugHuntWaitingRoom) window.history.back();
      tabSwitchRef.current = [];
      setTabSwitchPending(false);
      setToken(null);
      setTeam(null);
      setSubmitting(false);
      setCooldownSeconds(0);
      setCooldownDeadline(null);
      setNotice('');
      setRoundError('');
      setRoomIndex(0);
      setQIdx(0);
      setRoundState(null);
      setServerClock(null);
      setRoundOneHandoff(false);
      roundOneSignals.current = null;
      roundTwoRooms.current = [];
      setChallenges([]);
      setSelectedDetail(null);
      setActiveVerdict(null);
      setRecentVerdicts([]);
      setLeaderboardRows(null);
      setLeaderboardErr('');
      setCodeValue('');
      setAnnouncement(null);
      setScreen('s-login');
      prevRoundKeyRef.current = null;
      prevClearedRoomsRef.current = new Set();
      if (verdictPollTimerRef.current) clearTimeout(verdictPollTimerRef.current);
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      try {
        localStorage.removeItem(PENDING_TAB_SWITCH_KEY);
        localStorage.removeItem(PENDING_SUB_KEY);
        localStorage.removeItem(LOCAL_DRAFTS_KEY);
      } catch {}
      if (reasonMsg) showPopup(reasonMsg);
    },
    [showPopup]
  );

  const showDisqualification = useCallback((message) => {
    setDisqualification(message);
    try { localStorage.setItem(DISQUALIFICATION_KEY, message); } catch {}
    signOut();
    window.scrollTo({ top: 0 });
  }, [signOut]);

  const verifyTabSwitch = useCallback(async () => {
    if (!tabSwitchRef.current.length || tabSwitchInFlightRef.current) return;
    tabSwitchInFlightRef.current = true;
    try {
      while (tabSwitchRef.current.length) {
        const report = tabSwitchRef.current[0];
        try {
          const result = await teamApi.reportTabSwitch(report.token, report.roundNo, report.eventId);
          if (sessionRef.current !== report.token) return;
          if (result.status === 'disqualified') {
            showDisqualification('Your team was disqualified after two tab switches. Contact an organizer if you need a review.');
            return;
          }
          setTeam((current) => current && { ...current, tabSwitches: result.tabSwitches });
        } catch (err) {
          if (sessionRef.current !== report.token) return;
          if (err instanceof ApiError && err.status === 401) {
            signOut('Your team session is no longer active.');
            return;
          }
          if (!(err instanceof ApiError && err.code === 'round_not_running')) return;
        }
        tabSwitchRef.current.shift();
        saveTabSwitchReports(tabSwitchRef.current);
      }
      setTabSwitchPending(false);
    } finally {
      tabSwitchInFlightRef.current = false;
    }
  }, [showDisqualification, signOut]);

  async function handleLogout() {
    if (!token || loggingOut) return;
    setLoggingOut(true);
    try {
      await teamApi.logout(token);
      if (sessionRef.current === token) {
        try { localStorage.setItem(SIGN_OUT_KEY, token); } catch {}
        signOut();
      }
    } catch {
      showPopup('Could not confirm sign-out. Please try again before switching devices.');
    } finally {
      setLoggingOut(false);
    }
  }

  const handleTeamApiError = useCallback(
    async (err, fallbackToken) => {
      if (!(err instanceof ApiError)) return false;
      if (tabSwitchRef.current[0]?.token === (fallbackToken || token)) return true;
      if (err.code === 'team_disqualified') {
        if ((fallbackToken || token) === sessionRef.current) showDisqualification(err.message);
        return true;
      }
      if (err.status === 401) {
        if ((fallbackToken || token) === sessionRef.current) {
          signOut('Session expired or access code was replaced. Please sign in again.');
        }
        return true;
      }
      if (err.status === 409 && err.code === 'language_required') {
        setTeam((prev) => (prev ? { ...prev, language: null } : prev));
        setScreen('s-waiting');
        showPopup('Please choose and lock your language first.');
        return true;
      }
      if (err.status === 409 && err.code === 'language_already_selected') {
        const activeToken = fallbackToken || token;
        if (activeToken) {
          try {
            const me = await teamApi.me(activeToken);
            setTeam(me);
          } catch {}
        }
        return true;
      }
      if (err.status === 403 && err.code === 'round_not_running') {
        showPopup('Round is not currently running.');
        return true;
      }
      return false;
    },
    [showDisqualification, signOut, showPopup, token]
  );

  // Recover identity from the server. Browser storage only holds non-authorizing recovery data.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const legacy = localStorage.getItem(LEGACY_SESSION_KEY);
        if (legacy) legacySessionRef.current = JSON.parse(legacy)?.token;
        setDisqualification(localStorage.getItem(DISQUALIFICATION_KEY) || '');
      } catch {}
      try {
        localStorage.removeItem(LEGACY_SESSION_KEY);
        localStorage.removeItem('bughunt.pendingTabSwitch.v2');
      } catch {}
      try {
        const { team: me, sessionKey } = await teamApi.session();
        if (cancelled || !sessionKey || !me) return;
        legacySessionRef.current = null;
        sessionRef.current = sessionKey;
        try {
          const pending = JSON.parse(localStorage.getItem(PENDING_TAB_SWITCH_KEY));
          tabSwitchRef.current = Array.isArray(pending) ? pending.filter(report =>
            report?.token === sessionKey && [1, 2].includes(report.roundNo) &&
            typeof report.eventId === 'string' && /^[a-f0-9]{32}$/.test(report.eventId)) : [];
        } catch {}
        if (tabSwitchRef.current.length) {
          setTabSwitchPending(true);
          await verifyTabSwitch();
        }
        if (cancelled || sessionRef.current !== sessionKey) return;
        const currentTeam = await teamApi.me(sessionKey);
        if (cancelled || sessionRef.current !== sessionKey) return;
        setToken(sessionKey);
        setTeam(currentTeam);
        setScreen((cur) => (cur === 's-login' ? 's-waiting' : cur));
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401 && !tabSwitchRef.current.length) {
          const legacyToken = legacySessionRef.current;
          legacySessionRef.current = null;
          if (/^[A-Za-z0-9_-]{43}$/.test(legacyToken ?? '')) {
            await teamApi.endLegacySession(legacyToken).catch(() => {});
          }
          if (!cancelled) signOut();
        } else {
          showPopup('Could not restore your session. Refresh to reconnect.');
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    function syncStorage(event) {
      if (event.key === SIGN_OUT_KEY && event.newValue === sessionRef.current) signOut();
    }
    window.addEventListener('storage', syncStorage);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', syncStorage);
    };
  }, [signOut, showPopup, verifyTabSwitch]);

  useEffect(() => {
    if (!token || screen !== 's-waiting' || roundState?.status === 'ended') return;
    function guardWaitingRoom() {
      if (sessionRef.current === token && !window.history.state?.bugHuntWaitingRoom) {
        window.history.pushState({ ...window.history.state, bugHuntWaitingRoom: true }, '', window.location.href);
      }
    }
    guardWaitingRoom();
    window.addEventListener('popstate', guardWaitingRoom);
    return () => window.removeEventListener('popstate', guardWaitingRoom);
  }, [token, screen, roundState?.status]);

  const announcementStorageKey = token ? `${READ_ANNOUNCEMENT_KEY}.${token}` : null;
  const announcementKey = announcement ? `${announcement.id}:${announcement.createdAt}` : null;

  useEffect(() => {
    let savedKey = null;
    if (announcementStorageKey) {
      try { savedKey = localStorage.getItem(announcementStorageKey); } catch {}
    }
    setReadAnnouncementKey(savedKey);
  }, [announcementStorageKey]);

  const markAnnouncementRead = useCallback(() => {
    if (!announcementKey || !announcementStorageKey) return;
    setReadAnnouncementKey(announcementKey);
    try {
      localStorage.setItem(announcementStorageKey, announcementKey);
    } catch {}
  }, [announcementKey, announcementStorageKey]);

  const fetchSummary = useCallback(
    async (tok) => {
      if (!tok) return;
      try {
        const data = await teamApi.summary(tok);
        if (data && sessionRef.current === tok) setSummary(data);
      } catch (err) {
        await handleTeamApiError(err, tok);
      }
    },
    [handleTeamApiError]
  );

  const fetchChallenges = useCallback(
    async (tok, roundNo, selectFirstRepair = false) => {
      if (!tok) return;
      try {
        const list = await teamApi.challenges(tok);
        if (Array.isArray(list) && sessionRef.current === tok) {
          setChallenges(list);
          if (roundNo === 1) roundOneSignals.current = {
            recovered: list.filter(challenge => challenge.status === 'solved').length, total: list.length,
          };
          const nextRooms = buildRoomsFromChallenges(list, roundNo);
          if (roundNo === 2 && nextRooms.length) roundTwoRooms.current = nextRooms;
          if (roundNo === 2 && selectFirstRepair) {
            setRoomIndex(Math.max(0, nextRooms.findIndex(room => !room.cleared && !room.locked)));
            setQIdx(0);
          }
          const newlyCleared = nextRooms.filter(
            (r) => r.cleared && !prevClearedRoomsRef.current.has(r.name)
          );
          if (prevClearedRoomsRef.current.size > 0 && newlyCleared.length > 0) {
            setBurstKey((k) => k + 1);
            setMascotText(`Room cleared: ${newlyCleared[0].name}!`);
          }
          prevClearedRoomsRef.current = new Set(
            nextRooms.filter((r) => r.cleared).map((r) => r.name)
          );
        }
      } catch (err) {
        await handleTeamApiError(err, tok);
      }
    },
    [handleTeamApiError]
  );

  const fetchLeaderboard = useCallback(
    async (tok) => {
      try {
        const data = tok ? await teamApi.leaderboard(tok) : await teamApi.publicLeaderboard();
        if (sessionRef.current !== tok) return;
        if (Array.isArray(data)) {
          setLeaderboardRows(data);
          setLeaderboardErr('');
        }
      } catch (err) {
        if (sessionRef.current === tok) setLeaderboardErr(err?.message || 'Unable to load leaderboard.');
      }
    },
    []
  );

  // Poll GET /rounds/current every 5s when signed in & language is locked
  const fetchRoundStatus = useCallback(
    async (tok, hasLang) => {
      if (!tok || !hasLang) return;
      const sequence = ++roundRequestSequence.current;
      try {
        const r = await teamApi.currentRound(tok);
        if (sessionRef.current !== tok || sequence < latestRoundResponse.current) return;
        latestRoundResponse.current = sequence;
        setRoundError('');
        setRoundState(r);
        setServerClock(syncServerClock(r?.serverTime));

        const key = `${r?.roundNo ?? ''}:${r?.status ?? ''}`;
        const prevKey = prevRoundKeyRef.current;
        prevRoundKeyRef.current = key;
        if (r?.roundNo === 2 && ['1:running', '1:paused'].includes(prevKey)) {
          setRoundOneHandoff(roundOneSignals.current ?? {});
        }

        if (r?.status === 'running' || r?.status === 'paused') {
          if (key !== prevKey) {
            if (prevKey && !prevKey.startsWith(`${r?.roundNo ?? ''}:`)) {
              setRoomIndex(0);
              setQIdx(0);
            }
            await Promise.all([fetchChallenges(tok, r.roundNo, true), fetchSummary(tok)]);
            if (sessionRef.current !== tok || prevRoundKeyRef.current !== key) return;
            setScreen((cur) => (cur === 's-waiting' || cur === 's-login' ? 's-arena' : cur));
          }
        } else if (['scheduled', 'intermission', 'ended'].includes(r?.status)) {
          setChallenges([]);
          setSelectedDetail(null);
          setScreen((cur) => (cur === 's-arena' ? 's-waiting' : cur));
        }
      } catch (err) {
        if (sessionRef.current !== tok || sequence < latestRoundResponse.current) return;
        const handled = await handleTeamApiError(err, tok);
        if (!handled && sessionRef.current === tok) {
          setRoundError(err?.message || 'Waiting for backend connection…');
        }
      }
    },
    [fetchChallenges, fetchSummary, handleTeamApiError]
  );

  useEffect(() => {
    if (!token || !team?.language) return;
    fetchRoundStatus(token, true);

    const intervalId = setInterval(() => {
      if (!document.hidden) {
        fetchRoundStatus(token, true);
      }
    }, 5000);

    const onVisible = () => {
      if (!document.hidden) {
        fetchRoundStatus(token, true);
      }
    };
    const onFocus = () => fetchRoundStatus(token, true);

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [token, team?.language, fetchRoundStatus]);

  const activeRoundNo = roundState?.status === 'running' ? roundState.roundNo : null;
  useEffect(() => {
    if (!token || !team?.language || !activeRoundNo) return;
    let hiddenTimer;
    function cancelHiddenCheck() {
      clearTimeout(hiddenTimer);
      hiddenTimer = undefined;
    }
    function reportHiddenTab() {
      cancelHiddenCheck();
      if (sessionRef.current !== token) return;
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const eventId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      tabSwitchRef.current.push({ token, roundNo: activeRoundNo, eventId });
      setTabSwitchPending(true);
      saveTabSwitchReports(tabSwitchRef.current);
      void verifyTabSwitch();
    }
    let wasHidden = document.hidden;
    function onVisibilityChanged() {
      const hidden = document.hidden;
      if (hidden === wasHidden) return;
      wasHidden = hidden;
      if (hidden) {
        // Reloads also hide the document, then fire pagehide as it unloads.
        hiddenTimer = setTimeout(reportHiddenTab, 400);
      } else if (hiddenTimer !== undefined) {
        reportHiddenTab();
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChanged);
    window.addEventListener('pagehide', cancelHiddenCheck);
    return () => {
      cancelHiddenCheck();
      document.removeEventListener('visibilitychange', onVisibilityChanged);
      window.removeEventListener('pagehide', cancelHiddenCheck);
    };
  }, [token, team?.language, activeRoundNo, verifyTabSwitch]);

  useEffect(() => {
    function retryWhenVisible() {
      if (!document.hidden) void verifyTabSwitch();
    }
    document.addEventListener('visibilitychange', retryWhenVisible);
    window.addEventListener('online', verifyTabSwitch);
    return () => {
      document.removeEventListener('visibilitychange', retryWhenVisible);
      window.removeEventListener('online', verifyTabSwitch);
    };
  }, [verifyTabSwitch]);

  useEffect(() => {
    if (team?.tabSwitches === 1 && !tabSwitchPending) window.scrollTo({ top: 0 });
  }, [team?.tabSwitches, tabSwitchPending]);

  // Refresh leaderboard every 5s while viewing standings
  useEffect(() => {
    if (screen !== 's-board') return;
    fetchLeaderboard(token);
    const id = setInterval(() => {
      if (!document.hidden) fetchLeaderboard(token);
    }, 5000);
    return () => clearInterval(id);
  }, [screen, token, fetchLeaderboard]);

  // Poll GET /announcements/latest every 5s in waiting room and arena
  const fetchAnnouncement = useCallback(
    async (tok) => {
      if (!tok) return;
      try {
        const data = await teamApi.latestAnnouncement(tok);
        if (sessionRef.current !== tok) return;
        setAnnouncement(data);
      } catch (err) {
        await handleTeamApiError(err, tok);
      }
    },
    [handleTeamApiError]
  );

  useEffect(() => {
    if (!token) return;
    fetchAnnouncement(token);

    const intervalId = setInterval(() => {
      if (!document.hidden) fetchAnnouncement(token);
    }, 5000);

    const onVisible = () => {
      if (!document.hidden) fetchAnnouncement(token);
    };
    const onFocus = () => fetchAnnouncement(token);

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [token, fetchAnnouncement]);

  // Display the latest server deadline using monotonic elapsed time between polls.
  useEffect(() => {
    const computeRemaining = () => {
      if (!roundState) return ROUND_SECONDS;
      const now = readServerClock(serverClock);
      if (roundState.status === 'running' && roundState.endsAt && now !== null) {
        return Math.max(0, Math.ceil((Date.parse(roundState.endsAt) - now) / 1000));
      }
      if (roundState.status === 'paused' && roundState.endsAt && roundState.pausedAt) {
        return Math.max(
          0,
          Math.ceil((Date.parse(roundState.endsAt) - Date.parse(roundState.pausedAt)) / 1000)
        );
      }
      if (roundState.status === 'intermission' && roundState.intermissionEndsAt && now !== null) {
        return Math.max(
          0,
          Math.ceil((Date.parse(roundState.intermissionEndsAt) - now) / 1000)
        );
      }
      if (roundState.status === 'ended') return 0;
      return ROUND_SECONDS;
    };

    const tick = () => setRemaining(computeRemaining());
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [roundState, serverClock]);

  // Cooldown countdown for 429 rate_limited
  useEffect(() => {
    if (cooldownDeadline === null) return;
    function tick() {
      const seconds = Math.max(0, Math.ceil((cooldownDeadline - performance.now()) / 1000));
      setCooldownSeconds(seconds);
      if (!seconds) setCooldownDeadline(null);
    }
    const id = setInterval(tick, 250);
    tick();
    return () => clearInterval(id);
  }, [cooldownDeadline]);

  // Load challenge detail + draft + submission history when active challenge changes
  const activeChallengeId = curChallenge?.id;
  const activeLang = team?.language;

  useEffect(() => {
    if (!token || !activeChallengeId || !activeLang || screen !== 's-arena') return;
    let cancelled = false;

    (async () => {
      setLoadingDetail(true);
      setNotice('');
      setDraftStatus('');
      setActiveVerdict(null);
      try {
        const detail = await teamApi.challengeDetail(token, activeChallengeId);
        if (cancelled) return;
        setSelectedDetail(detail);

        const starter =
          detail?.languages?.find((l) => l.language === activeLang)?.buggyCode ?? '';

        let loadedCode = starter;
        try {
          const draft = await teamApi.getDraft(token, activeChallengeId, activeLang);
          if (!cancelled && typeof draft?.code === 'string') {
            loadedCode = draft.code;
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            // Check local browser fallback draft if a prior save failed at round change
            try {
              const rawFallback = localStorage.getItem(LOCAL_DRAFTS_KEY);
              const parsed = rawFallback ? JSON.parse(rawFallback) : {};
              const key = `${token}:${activeChallengeId}:${activeLang}`;
              if (typeof parsed[key] === 'string') {
                loadedCode = parsed[key];
              }
            } catch {}
          } else {
            await handleTeamApiError(err, token);
          }
        }

        if (cancelled) return;
        setCodeValue(loadedCode);

        try {
          const history = await teamApi.submissionsForChallenge(token, activeChallengeId);
          if (!cancelled && Array.isArray(history)) {
            setRecentVerdicts(history);
          }
        } catch {}
      } catch (err) {
        if (!cancelled) {
          const handled = await handleTeamApiError(err, token);
          if (!handled) setNotice(err?.message || 'Failed to load challenge details.');
        }
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, activeChallengeId, activeLang, screen, team?.id, handleTeamApiError]);

  // Resume polling any pending submission receipt across refresh/disconnect
  const pollVerdict = useCallback(
    (tok, submissionId) => {
      if (verdictPollTimerRef.current) clearTimeout(verdictPollTimerRef.current);

      let failedPolls = 0;
      const step = async () => {
        try {
          const verdict = await teamApi.submission(tok, submissionId);
          if (sessionRef.current !== tok) return;
          failedPolls = 0;
          setActiveVerdict(verdict);

          if (verdict.status === 'queued' || verdict.status === 'running') {
            verdictPollTimerRef.current = setTimeout(step, 1200 + Math.random() * 600);
            return;
          }

          setSubmitting(false);
          try {
            localStorage.removeItem(PENDING_SUB_KEY);
          } catch {}

          if (verdict.status === 'accepted') {
            setCheerCount((c) => c + 1);
            setMascotText('Nice fix! That room is humming again.');
            setNotice(
              verdict.pointsAwarded
                ? `Accepted! +${verdict.pointsAwarded} points awarded.`
                : 'Accepted!'
            );
            await Promise.allSettled([fetchChallenges(tok, roundState?.roundNo), fetchSummary(tok), fetchLeaderboard(tok)]);
          } else if (verdict.status === 'internal_error') {
            setNotice('Judging was temporarily unavailable. Your code is saved, and organizers can retry this receipt. No wrong-attempt penalty was applied.');
            showPopup('The judge is unavailable. Your submission is saved.');
          } else {
            await fetchSummary(tok);
            showPopup(`Verdict: ${verdict.status.replace('_', ' ')}. Check your code and try again.`);
          }

          if (verdict.challengeId) {
            try {
              const history = await teamApi.submissionsForChallenge(tok, verdict.challengeId);
              if (Array.isArray(history)) setRecentVerdicts(history);
            } catch {}
          }
        } catch (err) {
          const handled = await handleTeamApiError(err, tok);
          if (!handled && sessionRef.current === tok) {
            const delay = Math.min(8000, 1500 * 2 ** failedPolls);
            failedPolls = Math.min(3, failedPolls + 1);
            verdictPollTimerRef.current = setTimeout(step, delay + Math.random() * 500);
          } else {
            setSubmitting(false);
          }
        }
      };

      step();
    },
    [fetchChallenges, fetchLeaderboard, fetchSummary, handleTeamApiError, roundState?.roundNo, showPopup]
  );

  useEffect(() => {
    if (!token) return;
    try {
      const raw = localStorage.getItem(PENDING_SUB_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw);
      if (pending?.sessionKey === token && pending.submissionId) {
        setSubmitting(true);
        setActiveVerdict({ id: pending.submissionId, status: 'queued' });
        pollVerdict(token, pending.submissionId);
      }
    } catch {}
  }, [token, pollVerdict]);

  // Handlers
  async function handleTeamLogin(teamNameInput, accessCodeInput) {
    let res;
    try {
      res = await teamApi.login(teamNameInput, accessCodeInput);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'team_disqualified') showDisqualification(err.message);
      throw err;
    }
    const nextToken = res.sessionKey;
    const nextTeam = res.team;
    sessionRef.current = nextToken;
    setToken(nextToken);
    setTeam(nextTeam);
    setDisqualification('');
    setScreen('s-waiting');
    try {
      localStorage.setItem('bughunt.role', 'team');
      localStorage.removeItem(DISQUALIFICATION_KEY);
    } catch {}
    window.scrollTo({ top: 0 });
  }

  async function handleLockLanguage(chosenLang) {
    if (!token) return;
    try {
      const updatedTeam = await teamApi.setLanguage(token, chosenLang);
      if (sessionRef.current !== token) return;
      setTeam(updatedTeam);
      const info = LANGUAGE_MAP[updatedTeam.language || chosenLang];
      showPopup(`${info?.name || chosenLang} locked in.`, 'info');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === 'language_already_selected') {
        const me = await teamApi.me(token);
        if (sessionRef.current !== token) return;
        setTeam(me);
        return;
      }
      throw err;
    }
  }

  function handleSelectTab(nextId) {
    if (tabSwitchRef.current.length || (nextId === 's-waiting' && waitingLocked)) return;
    if (nextId === 's-login' && token && team) {
      return;
    }

    if (nextId === 's-waiting') {
      if (!token || !team) {
        showPopup('Sign in as a team to open the waiting room.');
        return;
      }
    }

    if (nextId === 's-arena') {
      if (!token || !team) {
        showPopup('Sign in as a team first.');
        return;
      }
      if (!team.language) {
        showPopup('Choose and lock your language in the waiting room first.');
        setScreen('s-waiting');
        return;
      }
      const st = roundState?.status;
      if (st !== 'running' && st !== 'paused') {
        showPopup('Waiting for organizers to start the round.');
        setScreen('s-waiting');
        return;
      }
    }

    if (nextId === 's-board') {
      fetchLeaderboard(token);
    }

    setScreen(nextId);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleChangeCode(nextCode) {
    setCodeValue(nextCode);
    if (!token || !curChallenge || !team?.language) return;

    const draftKey = `${token}:${curChallenge.id}:${team.language}`;
    try {
      const raw = localStorage.getItem(LOCAL_DRAFTS_KEY);
      const map = raw ? JSON.parse(raw) : {};
      map[draftKey] = nextCode;
      localStorage.setItem(LOCAL_DRAFTS_KEY, JSON.stringify(map));
    } catch {}

    setDraftStatus('Saving…');
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    const challengeId = curChallenge.id;
    const lang = team.language;

    draftSaveTimerRef.current = setTimeout(async () => {
      try {
        await teamApi.saveDraft(token, challengeId, lang, nextCode);
        setDraftStatus('Saved');
      } catch (err) {
        const handled = await handleTeamApiError(err, token);
        if (!handled) {
          setDraftStatus('Saved locally');
        }
      }
    }, 600);
  }

  async function handleResetCode() {
    if (!token || !curChallenge || !team?.language) return;
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);

    const starter =
      selectedDetail?.languages?.find((l) => l.language === team.language)?.buggyCode ?? '';

    try {
      await teamApi.deleteDraft(token, curChallenge.id, team.language);
      setCodeValue(starter);
      setDraftStatus('Reset to starter');
      setNotice('');
      try {
        const raw = localStorage.getItem(LOCAL_DRAFTS_KEY);
        const map = raw ? JSON.parse(raw) : {};
        delete map[`${token}:${curChallenge.id}:${team.language}`];
        localStorage.setItem(LOCAL_DRAFTS_KEY, JSON.stringify(map));
      } catch {}
    } catch (err) {
      const handled = await handleTeamApiError(err, token);
      if (!handled) {
        showPopup(err?.message || 'Could not reset draft.');
      }
    }
  }

  async function handleSubmit() {
    if (!token || !curChallenge || !team?.language || submitting || cooldownSeconds > 0 || tabSwitchRef.current.length) return;
    if (roundState?.status !== 'running') {
      showPopup('Submissions are closed. Checking the current round…');
      void fetchRoundStatus(token, true);
      return;
    }

    let payload = null;
    try {
      const existingRaw = localStorage.getItem(PENDING_SUB_KEY);
      const existing = existingRaw ? JSON.parse(existingRaw) : null;
      if (
        existing?.sessionKey === token &&
        !existing.submissionId &&
        existing.challengeId === curChallenge.id &&
        existing.language === team.language &&
        existing.code === codeValue &&
        existing.idempotencyKey
      ) {
        payload = existing;
      }
    } catch {}

    if (!payload) {
      payload = {
        challengeId: curChallenge.id,
        language: team.language,
        code: codeValue,
        idempotencyKey: makeIdempotencyKey(),
      };
      try {
        localStorage.setItem(PENDING_SUB_KEY, JSON.stringify({ ...payload, sessionKey: token }));
      } catch {}
    }

    setSubmitting(true);
    setNotice('');
    setActiveVerdict({ id: 'pending', challengeId: payload.challengeId, status: 'sending' });

    try {
      const receipt = await teamApi.submit(token, payload);
      if (sessionRef.current !== token) return;
      try {
        localStorage.setItem(
          PENDING_SUB_KEY,
          JSON.stringify({ ...payload, sessionKey: token, submissionId: receipt.submissionId })
        );
      } catch {}
      setActiveVerdict({ id: receipt.submissionId, challengeId: payload.challengeId, status: receipt.status || 'queued' });
      pollVerdict(token, receipt.submissionId);
    } catch (err) {
      if (sessionRef.current !== token) return;
      setSubmitting(false);
      setActiveVerdict(null);
      if (submissionUnconfirmed(err)) {
        setNotice('Receipt unconfirmed. Submit the same code again to recover the original receipt.');
        return;
      }
      if (err instanceof ApiError && err.status === 429) {
        const waitSec = err.retryAfterSeconds || 8;
        setCooldownSeconds(waitSec);
        setCooldownDeadline(performance.now() + waitSec * 1000);
        showPopup(err.message || `Wait ${waitSec}s before submitting again.`);
        return;
      }
      const handled = await handleTeamApiError(err, token);
      if (!handled) {
        showPopup(err?.message || 'Submission failed. Click Submit again to retry safely.');
      }
    }
  }

  const lockedLangName = team?.language
    ? LANGUAGE_MAP[team.language]?.name || team.language
    : null;
  const hasUnreadAnnouncement = Boolean(
    announcementKey && announcementKey !== readAnnouncementKey
  );
  const showMissionFinale = team?.language && screen === 's-waiting' && roundState?.roundNo === 2 && roundState.status === 'ended';
  const waitingLocked = roundState?.roundNo === 2 || ['running', 'paused', 'ended'].includes(roundState?.status);

  return (
    <MotionConfig reducedMotion="user">
    <div className="signal-app" data-palette={palette} data-zero-screen={screen}>
      {(showMissionFinale || (screen !== 's-login' && screen !== 's-waiting')) &&
        <SpaceBackdrop isGame starsOnly={showMissionFinale || screen === 's-arena'} />}
      <ConfettiBurst burstKey={burstKey} />

      <div className="signal-intro" aria-hidden="true">
        <div className="signal-intro-inner">
          <strong className="signal-intro-mark">✳</strong>
          <strong className="signal-intro-title">Bug Hunt</strong>
          <small>Acquiring courier signal</small>
          <span className="signal-intro-line" />
        </div>
      </div>
      <div className="page signal-page">
        {!tabSwitchPending && <TopBar
          activeScreen={screen}
          onSelectTab={handleSelectTab}
          teamName={team?.name}
          lockedLangName={lockedLangName}
          onSignOut={handleLogout}
          signingOut={loggingOut}
          showArena={['running', 'paused'].includes(roundState?.status)}
          showWaiting={!waitingLocked}
          announcement={announcement}
          hasUnreadAnnouncement={hasUnreadAnnouncement}
          onMarkAnnouncementRead={markAnnouncementRead}
        />}

        <main>
          <AnimatePresence>
            {disqualification && (
              <SignalNotice key="disqualification" kind="disqualified">{disqualification}</SignalNotice>
            )}
            {team?.tabSwitches === 1 && !tabSwitchPending && (
              <SignalNotice key="warning" kind="warning">
                If you switch tabs again during an active round, your team will be disqualified.
              </SignalNotice>
            )}
          </AnimatePresence>
          {tabSwitchPending ? (
            <section className="signal-break-card" aria-label="Verifying tab switch">
              <h2>Checking your session</h2>
              <p>Switching tabs during a running round can disqualify your team.</p>
              <button type="button" className="signal-primary" onClick={verifyTabSwitch}>Retry check</button>
            </section>
          ) : <AnimatePresence mode="wait">
            {roundOneHandoff && (
              <RoundOneComplete key="round-one-complete" signals={roundOneHandoff} onVisibilityChange={setRoundOneHandoff} />
            )}
            {!roundOneHandoff && showMissionFinale && <RoundTwoComplete key="round-two-complete"
              rooms={roundTwoRooms.current} onViewStandings={() => handleSelectTab('s-board')} />}
            {!roundOneHandoff && !showMissionFinale && (screen === 's-login' || screen === 's-waiting') && (
              <SignalCheckIn
                key="check-in"
                team={team}
                restoring={restoring}
                round={roundState}
                roundError={roundError}
                remaining={remaining}
                onLogin={handleTeamLogin}
                onLockLanguage={handleLockLanguage}
                onEnterArena={() => setScreen('s-arena')}
              />
            )}

            {!roundOneHandoff && screen === 's-arena' && (
              <ArenaScreen
                key="s-arena"
                roundNo={roundState?.roundNo || 1}
                roundStatus={roundState?.status || 'running'}
                remainingSeconds={remaining}
                points={summary.points ?? 0}
                wrong={summary.wrongSubmissions ?? 0}
                rooms={rooms}
                currentRoomIndex={roomIndex}
                qIdx={qIdx}
                selectedDetail={selectedDetail}
                loadingDetail={loadingDetail}
                codeValue={codeValue}
                lang={team?.language || 'python'}
                mascotText={mascotText}
                cheerCount={cheerCount}
                activeVerdict={activeVerdict}
                recentVerdicts={recentVerdicts}
                submitting={submitting}
                cooldownSeconds={cooldownSeconds}
                draftStatus={draftStatus}
                notice={notice}
                onSelectRoom={(ri, qi = 0) => {
                  setRoomIndex(ri);
                  setQIdx(qi);
                }}
                onSelectQuestion={(qi) => setQIdx(qi)}
                onChangeCode={handleChangeCode}
                onResetCode={handleResetCode}
                onSubmit={handleSubmit}
              />
            )}

            {!roundOneHandoff && screen === 's-board' && (
              <LeaderboardScreen
                key="s-board"
                rows={leaderboardRows}
                teamId={team?.id}
                teamName={team?.name}
                round={roundState}
                remainingSeconds={remaining}
                error={leaderboardErr}
              />
            )}
          </AnimatePresence>}
        </main>
        <footer className="signal-footer">
          <span className="signal-eyebrow" style={{ margin: 0 }}>Bug Hunt · Protocol Zero-G</span>
        </footer>
      </div>

      <div className="signal-broadcast-viewport">
        <AnimatePresence mode="wait">
          {team && hasUnreadAnnouncement && (
            <SignalNotice key={announcementKey} kind="broadcast" onDismiss={markAnnouncementRead}>
              {announcement.message}
            </SignalNotice>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {popup && (
          <motion.div
            key={popup.text}
            className={`popup ${popup.tone === 'info' ? 'info' : ''}`}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, x: '-50%', scale: 0.96 }}
            animate={{ opacity: 1, y: 0, x: '-50%', scale: 1 }}
            exit={{ opacity: 0, y: 12, x: '-50%', scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          >
            {popup.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
