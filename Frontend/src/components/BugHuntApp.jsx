'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ApiError, submissionUnconfirmed, teamApi } from '@/lib/api';
import { readServerClock, syncServerClock } from '@/lib/serverClock';
import { courierParts } from '@/lib/courier-scene';
import {
  LANGUAGE_MAP,
  ROUND_SECONDS,
  buildRoomsFromChallenges,
  isQuestionSolved,
} from '@/lib/gameData';
import SpaceBackdrop from './SpaceBackdrop';
import TopBar from './TopBar';
import SignalCheckIn from './SignalCheckIn';
import RoundTwoComplete from './RoundTwoComplete';
import ArenaScreen from './ArenaScreen';
import LeaderboardScreen from './LeaderboardScreen';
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
  const [resetting, setResetting] = useState(false);
  const [reloadAnswer, setReloadAnswer] = useState(0);
  const pendingSubmission = useRef(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [cooldownDeadline, setCooldownDeadline] = useState(null);

  const [leaderboardRows, setLeaderboardRows] = useState(null);
  const [leaderboardErr, setLeaderboardErr] = useState('');

  const [mascotText, setMascotText] = useState('Hi! Find the bug in this function, then submit.');
  const [cheerCount, setCheerCount] = useState(0);
  const [notice, setNotice] = useState('');

  const [popup, setPopup] = useState(null);
  const [announcement, setAnnouncement] = useState(null);
  const [readAnnouncementKey, setReadAnnouncementKey] = useState(null);
  const popupTimerRef = useRef(null);
  const draftSaveTimers = useRef(new Map());
  const draftWrites = useRef(new Map());
  const verdictPollTimerRef = useRef(null);
  const prevRoundKeyRef = useRef(null);
  const roundRequestSequence = useRef(0);
  const latestRoundResponse = useRef(0);

  const rooms = useMemo(() => buildRoomsFromChallenges(challenges, roundState?.roundNo), [challenges, roundState?.roundNo]);
  const curRoom = rooms[roomIndex] || null;
  const curChallenge = curRoom?.challenges?.[qIdx] || null;
  const currentDetail = selectedDetail?.id === curChallenge?.id ? selectedDetail : null;
  const solved = isQuestionSolved(curChallenge) || isQuestionSolved(currentDetail) ||
    (activeVerdict?.status === 'accepted' && activeVerdict.challengeId === curChallenge?.id);
  const controlsLocked = screen === 's-arena' && (submitting || resetting);
  const canEdit = Boolean(currentDetail && !loadingDetail && !solved && !controlsLocked && screen === 's-arena');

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
      setResetting(false);
      pendingSubmission.current = null;
      setCooldownSeconds(0);
      setCooldownDeadline(null);
      setNotice('');
      setRoundError('');
      setRoomIndex(0);
      setQIdx(0);
      setRoundState(null);
      setServerClock(null);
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
      if (verdictPollTimerRef.current) clearTimeout(verdictPollTimerRef.current);
      for (const timer of draftSaveTimers.current.values()) clearTimeout(timer);
      draftSaveTimers.current.clear();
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
    if (!token || loggingOut || controlsLocked) return;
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
      if (err.status === 409 && err.code === 'answer_locked') {
        if (!pendingSubmission.current && sessionRef.current === (fallbackToken || token)) {
          setReloadAnswer(value => value + 1);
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
    if (!token || screen !== 's-waiting' || (roundState?.roundNo === 2 && roundState.status === 'ended')) return;
    function guardWaitingRoom() {
      if (sessionRef.current === token && !window.history.state?.bugHuntWaitingRoom) {
        window.history.pushState({ ...window.history.state, bugHuntWaitingRoom: true }, '', window.location.href);
      }
    }
    guardWaitingRoom();
    window.addEventListener('popstate', guardWaitingRoom);
    return () => window.removeEventListener('popstate', guardWaitingRoom);
  }, [token, screen, roundState?.roundNo, roundState?.status]);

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

  // Keep the previous ship for the last repair. A returning team has already seen takeoff.
  const finishRepairs = useCallback(() => {
    if (prevRoundKeyRef.current === '2:complete') return;
    prevRoundKeyRef.current = '2:complete';
    const showLaunch = roundTwoRooms.current.length > 0;
    setRoundState(current => ({ ...current, roundNo: 2, status: 'ended', teamCompleted: true }));
    setScreen(showLaunch ? 's-launch' : 's-board');
    window.scrollTo({ top: 0 });
  }, []);

  const fetchChallenges = useCallback(
    async (tok, roundNo, selectFirstRepair = false) => {
      if (!tok) return;
      try {
        const list = await teamApi.challenges(tok);
        if (Array.isArray(list) && sessionRef.current === tok &&
            prevRoundKeyRef.current !== '2:complete' &&
            prevRoundKeyRef.current?.startsWith(`${roundNo}:`)) {
          setChallenges(list);
          const nextRooms = buildRoomsFromChallenges(list, roundNo);
          if (roundNo === 2 && nextRooms.length === courierParts.length && nextRooms.every(room => room.cleared)) {
            finishRepairs();
            return;
          }
          if (roundNo === 2 && nextRooms.length) roundTwoRooms.current = nextRooms;
          const pendingId = pendingSubmission.current?.challengeId;
          const pendingRoom = pendingId && nextRooms.find(room => room.challenges.some(q => q.id === pendingId));
          if (pendingRoom) {
            setRoomIndex(pendingRoom.index);
            setQIdx(pendingRoom.challenges.findIndex(q => q.id === pendingId));
          } else if (roundNo === 2 && selectFirstRepair) {
            setRoomIndex(Math.max(0, nextRooms.findIndex(room => !room.cleared && !room.locked)));
            setQIdx(0);
          }
        }
      } catch (err) {
        await handleTeamApiError(err, tok);
      }
    },
    [finishRepairs, handleTeamApiError]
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
        if (prevRoundKeyRef.current === '2:complete') return;
        latestRoundResponse.current = sequence;
        setRoundError('');
        if (r?.roundNo === 2 && r.teamCompleted) {
          finishRepairs();
          return;
        }
        setRoundState(r);
        setServerClock(syncServerClock(r?.serverTime));

        const key = `${r?.roundNo ?? ''}:${r?.status ?? ''}`;
        const prevKey = prevRoundKeyRef.current;
        prevRoundKeyRef.current = key;

        if (r?.status === 'running' || r?.status === 'paused') {
          if (key !== prevKey) {
            if (prevKey && !prevKey.startsWith(`${r?.roundNo ?? ''}:`)) {
              setChallenges([]);
              setSelectedDetail(null);
              setActiveVerdict(null);
              setRoomIndex(0);
              setQIdx(0);
            }
            await Promise.all([fetchChallenges(tok, r.roundNo, true), fetchSummary(tok)]);
            if (sessionRef.current !== tok || prevRoundKeyRef.current !== key) return;
            setScreen((cur) => (cur === 's-waiting' || cur === 's-login' ? 's-arena' : cur));
          }
        } else if (key !== prevKey && ['scheduled', 'intermission', 'ended'].includes(r?.status)) {
          setChallenges([]);
          setSelectedDetail(null);
          // Return teams from either the arena or standings once, then allow break navigation.
          if (['1:running', '1:paused'].includes(prevKey)) {
            setScreen('s-waiting');
            window.scrollTo({ top: 0 });
          } else {
            setScreen((cur) => (cur === 's-arena' ? 's-waiting' : cur));
          }
        }
      } catch (err) {
        if (sessionRef.current !== tok || sequence < latestRoundResponse.current) return;
        const handled = await handleTeamApiError(err, tok);
        if (!handled && sessionRef.current === tok) {
          setRoundError(err?.message || 'Waiting for backend connection…');
        }
      }
    },
    [fetchChallenges, fetchSummary, finishRepairs, handleTeamApiError]
  );

  useEffect(() => {
    if (!token || !team?.language || roundState?.teamCompleted) return;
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
  }, [token, team?.language, roundState?.teamCompleted, fetchRoundStatus]);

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

  // Resume polling any pending submission receipt across refresh/disconnect
  const pollVerdict = useCallback(
    (tok, submissionId, roundNo) => {
      if (verdictPollTimerRef.current) clearTimeout(verdictPollTimerRef.current);

      let failedPolls = 0;
      const step = async () => {
        try {
          const verdict = await teamApi.submission(tok, submissionId);
          if (sessionRef.current !== tok || pendingSubmission.current?.submissionId !== submissionId) return;
          failedPolls = 0;
          setActiveVerdict(verdict);

          if (verdict.status === 'queued' || verdict.status === 'running') {
            verdictPollTimerRef.current = setTimeout(step, 1200 + Math.random() * 600);
            return;
          }

          pendingSubmission.current = null;
          setSubmitting(false);
          try {
            localStorage.removeItem(PENDING_SUB_KEY);
          } catch {}

          if (verdict.status === 'accepted') {
            setChallenges(list => list.map(question => question.id === verdict.challengeId
              ? { ...question, status: 'solved' } : question));
            setCheerCount((c) => c + 1);
            setMascotText('Nice fix! That room is humming again.');
            setNotice(
              verdict.pointsAwarded
                ? `Accepted! +${verdict.pointsAwarded} points awarded.`
                : 'Accepted!'
            );
            await Promise.allSettled([fetchChallenges(tok, roundNo), fetchSummary(tok), fetchLeaderboard(tok)]);
          } else if (verdict.status === 'internal_error') {
            setNotice('Judging was temporarily unavailable. Your code is saved, and organizers can retry this receipt. No wrong-attempt penalty was applied.');
            showPopup('The judge is unavailable. Your submission is saved.');
          } else {
            showPopup(`Verdict: ${verdict.status.replace('_', ' ')}. Check your code and try again.`);
            await fetchSummary(tok);
          }

          if (verdict.challengeId) {
            try {
              const history = await teamApi.submissionsForChallenge(tok, verdict.challengeId);
              if (Array.isArray(history)) setRecentVerdicts(history);
            } catch {}
          }
        } catch (err) {
          if (sessionRef.current !== tok || pendingSubmission.current?.submissionId !== submissionId) return;
          const handled = await handleTeamApiError(err, tok);
          if (!handled && sessionRef.current === tok) {
            const delay = Math.min(8000, 1500 * 2 ** failedPolls);
            failedPolls = Math.min(3, failedPolls + 1);
            verdictPollTimerRef.current = setTimeout(step, delay + Math.random() * 500);
          } else {
            pendingSubmission.current = null;
            setSubmitting(false);
            setActiveVerdict(null);
          }
        }
      };

      step();
    },
    [fetchChallenges, fetchLeaderboard, fetchSummary, handleTeamApiError, showPopup]
  );

  useEffect(() => {
    // Restore the receipt before the first challenge list chooses a question.
    if (!token || pendingSubmission.current) return;
    try {
      const raw = localStorage.getItem(PENDING_SUB_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw);
      if (pending?.sessionKey === token && pending.submissionId && (pending.roundNo || roundState?.roundNo)) {
        pendingSubmission.current = pending;
        setSubmitting(true);
        setActiveVerdict({ id: pending.submissionId, challengeId: pending.challengeId, status: 'queued' });
        pollVerdict(token, pending.submissionId, pending.roundNo ?? roundState.roundNo);
      }
    } catch {}
  }, [token, roundState?.roundNo, pollVerdict]);

  // Load challenge detail + draft + submission history when active challenge changes
  const activeChallengeId = curChallenge?.id;
  const activeLang = team?.language;

  useEffect(() => {
    if (!token || !activeChallengeId || !activeLang || screen !== 's-arena') return;
    let cancelled = false;

    (async () => {
      setLoadingDetail(true);
      setSelectedDetail(null);
      setRecentVerdicts([]);
      setCodeValue('');
      setNotice('');
      setDraftStatus('');
      setActiveVerdict(previous => previous?.challengeId === activeChallengeId ? previous : null);
      try {
        const detail = await teamApi.challengeDetail(token, activeChallengeId);
        if (cancelled) return;
        const starter =
          detail?.languages?.find((l) => l.language === activeLang)?.buggyCode ?? '';

        let loadedCode = starter;
        let lockedDraft = null;
        try {
          const draft = await teamApi.getDraft(token, activeChallengeId, activeLang);
          if (!cancelled && typeof draft?.code === 'string') {
            loadedCode = draft.code;
            if (draft.submissionId) lockedDraft = draft;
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
        setSelectedDetail(lockedDraft?.status === 'accepted' ? { ...detail, status: 'solved' } : detail);
        const pending = pendingSubmission.current;
        setCodeValue(!lockedDraft && pending?.challengeId === activeChallengeId ? pending.code : loadedCode);
        if (!pending && ['queued', 'running'].includes(lockedDraft?.status)) {
          // The server may have received Submit just before the browser lost the receipt.
          const restored = { ...lockedDraft, challengeId: activeChallengeId, roundNo: roundState.roundNo, sessionKey: token };
          pendingSubmission.current = restored;
          try { localStorage.setItem(PENDING_SUB_KEY, JSON.stringify(restored)); } catch {}
          setSubmitting(true);
          setActiveVerdict({ id: restored.submissionId, challengeId: activeChallengeId, status: restored.status });
          pollVerdict(token, restored.submissionId, restored.roundNo);
        }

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
  }, [token, activeChallengeId, activeLang, screen, team?.id, handleTeamApiError, roundState?.roundNo, pollVerdict, reloadAnswer]);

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
    if (controlsLocked || tabSwitchRef.current.length || (nextId === 's-waiting' && waitingLocked)) return;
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
    if (!canEdit || pendingSubmission.current) return;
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
    clearTimeout(draftSaveTimers.current.get(draftKey));
    const challengeId = curChallenge.id;
    const lang = team.language;

    draftSaveTimers.current.set(draftKey, setTimeout(async () => {
      draftSaveTimers.current.delete(draftKey);
      const writes = draftWrites.current;
      const write = (writes.get(draftKey) ?? Promise.resolve())
        .catch(() => {})
        .then(() => teamApi.saveDraft(token, challengeId, lang, nextCode));
      writes.set(draftKey, write);
      try {
        await write;
        setDraftStatus('Saved');
      } catch (err) {
        if (err instanceof ApiError && err.code === 'answer_locked') return;
        const handled = await handleTeamApiError(err, token);
        if (!handled) {
          setDraftStatus('Saved locally');
        }
      } finally {
        if (writes.get(draftKey) === write) writes.delete(draftKey);
      }
    }, 600));
  }

  async function handleResetCode() {
    if (!canEdit || pendingSubmission.current || !token || !curChallenge || !team?.language) return;
    const { id } = curChallenge;
    const lang = team.language;
    const draftKey = `${token}:${id}:${lang}`;
    const starter = currentDetail.languages?.find(item => item.language === lang)?.buggyCode ?? '';
    setResetting(true);
    clearTimeout(draftSaveTimers.current.get(draftKey));
    draftSaveTimers.current.delete(draftKey);
    try {
      // Finish any in-flight autosave before deleting so it cannot restore the old draft.
      await draftWrites.current.get(draftKey)?.catch(() => {});
      if (sessionRef.current !== token) return;
      await teamApi.deleteDraft(token, id, lang);
      if (sessionRef.current !== token) return;
      try {
        const drafts = JSON.parse(localStorage.getItem(LOCAL_DRAFTS_KEY) || '{}');
        delete drafts[draftKey];
        localStorage.setItem(LOCAL_DRAFTS_KEY, JSON.stringify(drafts));
      } catch {}
      setCodeValue(starter);
      setDraftStatus('Reset to starter');
      setActiveVerdict(null);
      setNotice('');
      setPopup(null);
    } catch (err) {
      if (sessionRef.current === token && !await handleTeamApiError(err, token)) {
        setDraftStatus('');
        showPopup(err?.message || 'Could not reset draft.');
      }
    } finally {
      setResetting(false);
    }
  }

  async function handleSubmit() {
    if (!canEdit || pendingSubmission.current || !token || !curChallenge || !team?.language ||
        cooldownSeconds > 0 || tabSwitchRef.current.length) return;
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

    pendingSubmission.current = { ...payload, sessionKey: token, roundNo: roundState.roundNo };
    setSubmitting(true);
    setPopup(null);
    setNotice('');
    setActiveVerdict({ id: 'pending', challengeId: payload.challengeId, status: 'sending' });

    try {
      const receipt = await teamApi.submit(token, payload);
      if (sessionRef.current !== token) return;
      pendingSubmission.current.submissionId = receipt.submissionId;
      try {
        localStorage.setItem(PENDING_SUB_KEY, JSON.stringify(pendingSubmission.current));
      } catch {}
      setActiveVerdict({ id: receipt.submissionId, challengeId: payload.challengeId, status: receipt.status || 'queued' });
      pollVerdict(token, receipt.submissionId, roundState.roundNo);
    } catch (err) {
      if (sessionRef.current !== token) return;
      pendingSubmission.current = null;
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
  const waitingLocked = ['running', 'paused'].includes(roundState?.status) ||
    (roundState?.roundNo === 2 && roundState.status === 'ended');

  return (
    <MotionConfig reducedMotion="user">
    <div className="signal-app" data-palette={palette} data-zero-screen={screen === 's-launch' ? 's-waiting' : screen}>
      {(showMissionFinale || (screen !== 's-login' && screen !== 's-waiting')) &&
        <SpaceBackdrop isGame starsOnly={showMissionFinale || screen === 's-launch' || screen === 's-arena'} />}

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
          controlsLocked={controlsLocked}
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
            {team?.tabSwitches === 1 && !tabSwitchPending && !roundState?.teamCompleted && (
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
            {(screen === 's-launch' || showMissionFinale) && <RoundTwoComplete key="round-two-complete"
              launching={screen === 's-launch'}
              rooms={roundTwoRooms.current} onViewStandings={() => handleSelectTab('s-board')} />}
            {!showMissionFinale && (screen === 's-login' || screen === 's-waiting') && (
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

            {screen === 's-arena' && (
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
                selectedDetail={currentDetail}
                loadingDetail={loadingDetail}
                codeValue={currentDetail ? codeValue : ''}
                lang={team?.language || 'python'}
                mascotText={mascotText}
                cheerCount={cheerCount}
                activeVerdict={activeVerdict}
                recentVerdicts={recentVerdicts}
                isJudging={submitting}
                resetting={resetting}
                isSolved={solved}
                cooldownSeconds={cooldownSeconds}
                draftStatus={draftStatus}
                notice={notice}
                onSelectRoom={(ri, qi = 0) => {
                  if (controlsLocked || pendingSubmission.current) return;
                  setRoomIndex(ri);
                  setQIdx(qi);
                }}
                onChangeCode={handleChangeCode}
                onResetCode={handleResetCode}
                onSubmit={handleSubmit}
              />
            )}

            {screen === 's-board' && (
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
            <SignalNotice key={announcementKey} kind="broadcast" onDismiss={controlsLocked ? undefined : markAnnouncementRead}>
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
