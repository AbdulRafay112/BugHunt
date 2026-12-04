'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ApiError, teamApi } from '@/lib/api';
import {
  LANGUAGE_MAP,
  ROUND_SECONDS,
  buildRoomsFromChallenges,
} from '@/lib/gameData';
import SpaceBackdrop from './SpaceBackdrop';
import TopBar from './TopBar';
import SignalCheckIn from './SignalCheckIn';
import ArenaScreen from './ArenaScreen';
import LeaderboardScreen from './LeaderboardScreen';
import ConfettiBurst from './ConfettiBurst';

const SESSION_KEY = 'bughunt.session.v2';
const PENDING_SUB_KEY = 'bughunt.pendingSubmission.v2';
const LOCAL_DRAFTS_KEY = 'bughunt.localDrafts.v2';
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

export default function BugHuntApp({ initialServerNow }) {
  const [screen, setScreen] = useState('s-login');
  const [token, setToken] = useState(null);
  const [team, setTeam] = useState(null);
  const [restoring, setRestoring] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const palette = 'ice';
  const sessionRef = useRef(null);

  const [roundState, setRoundState] = useState(null);
  const [roundError, setRoundError] = useState('');
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [remaining, setRemaining] = useState(ROUND_SECONDS);
  const [oxy, setOxy] = useState(100);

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

  const [leaderboardRows, setLeaderboardRows] = useState([]);
  const [leaderboardErr, setLeaderboardErr] = useState('');

  const [mascotText, setMascotText] = useState('Hi! Find the bug in this function, then submit.');
  const [cheerCount, setCheerCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [burstKey, setBurstKey] = useState(0);

  const [popup, setPopup] = useState(null);
  const [introKey, setIntroKey] = useState(0);
  const [announcement, setAnnouncement] = useState(null);
  const [readAnnouncementId, setReadAnnouncementId] = useState(null);
  const popupTimerRef = useRef(null);
  const draftSaveTimerRef = useRef(null);
  const verdictPollTimerRef = useRef(null);
  const prevRoundKeyRef = useRef(null);
  const prevClearedRoomsRef = useRef(new Set());
  const prevAnnouncementIdRef = useRef(undefined);

  const rooms = useMemo(() => buildRoomsFromChallenges(challenges), [challenges]);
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
      setToken(null);
      setTeam(null);
      setSubmitting(false);
      setCooldownSeconds(0);
      setNotice('');
      setRoundError('');
      setRoomIndex(0);
      setQIdx(0);
      setRoundState(null);
      setChallenges([]);
      setSelectedDetail(null);
      setActiveVerdict(null);
      setRecentVerdicts([]);
      setCodeValue('');
      setAnnouncement(null);
      setScreen('s-login');
      prevRoundKeyRef.current = null;
      prevClearedRoomsRef.current = new Set();
      prevAnnouncementIdRef.current = undefined;
      if (verdictPollTimerRef.current) clearTimeout(verdictPollTimerRef.current);
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      try {
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(PENDING_SUB_KEY);
      } catch {}
      if (reasonMsg) showPopup(reasonMsg);
    },
    [showPopup]
  );

  async function handleLogout() {
    if (!token || loggingOut) return;
    setLoggingOut(true);
    try {
      await teamApi.logout(token);
      if (sessionRef.current === token) signOut();
    } catch {
      showPopup('Could not confirm sign-out. Please try again before switching devices.');
    } finally {
      setLoggingOut(false);
    }
  }

  const handleTeamApiError = useCallback(
    async (err, fallbackToken) => {
      if (!(err instanceof ApiError)) return false;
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
        setScreen('s-waiting');
        return true;
      }
      return false;
    },
    [signOut, showPopup, token]
  );

  // Restore session on mount & verify via GET /me
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (!saved?.token) return;
        const me = await teamApi.me(saved.token);
        if (cancelled) return;
        sessionRef.current = saved.token;
        setToken(saved.token);
        setTeam(me);
        localStorage.setItem(SESSION_KEY, JSON.stringify({ token: saved.token, team: me }));
        setScreen((cur) => (cur === 's-login' ? 's-waiting' : cur));
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
        } else {
          showPopup('Could not restore your session. Refresh to reconnect.');
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    function syncStorage(event) {
      if (event.key === SESSION_KEY && !event.newValue && sessionRef.current) signOut();
    }
    window.addEventListener('storage', syncStorage);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', syncStorage);
    };
  }, [signOut, showPopup]);

  useEffect(() => {
    try {
      const savedReadId = localStorage.getItem(READ_ANNOUNCEMENT_KEY);
      if (savedReadId !== null && /^\d+$/.test(savedReadId)) setReadAnnouncementId(Number(savedReadId));
    } catch {}
  }, []);

  const markAnnouncementRead = useCallback(() => {
    if (!announcement?.id) return;
    setReadAnnouncementId(announcement.id);
    try {
      localStorage.setItem(READ_ANNOUNCEMENT_KEY, String(announcement.id));
    } catch {}
  }, [announcement]);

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
    async (tok) => {
      if (!tok) return;
      try {
        const list = await teamApi.challenges(tok);
        if (Array.isArray(list) && sessionRef.current === tok) {
          setChallenges(list);
          const nextRooms = buildRoomsFromChallenges(list);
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
      setLeaderboardErr('');
      try {
        const data = tok ? await teamApi.leaderboard(tok) : await teamApi.publicLeaderboard();
        if (Array.isArray(data)) setLeaderboardRows(data);
      } catch (err) {
        setLeaderboardErr(err?.message || 'Unable to load leaderboard.');
      }
    },
    []
  );

  // Poll GET /rounds/current every 5s when signed in & language is locked
  const fetchRoundStatus = useCallback(
    async (tok, hasLang) => {
      if (!tok || !hasLang) return;
      try {
        const r = await teamApi.currentRound(tok);
        if (sessionRef.current !== tok) return;
        setRoundError('');
        setRoundState(r);
        if (r?.serverTime) {
          setServerOffsetMs(Date.parse(r.serverTime) - Date.now());
        }

        const key = `${r?.roundNo ?? ''}:${r?.status ?? ''}`;
        const prevKey = prevRoundKeyRef.current;
        prevRoundKeyRef.current = key;

        if (r?.status === 'running' || r?.status === 'paused') {
          if (key !== prevKey) {
            if (prevKey && !prevKey.startsWith(`${r?.roundNo ?? ''}:`)) {
              setRoomIndex(0);
              setQIdx(0);
            }
            await Promise.all([fetchChallenges(tok), fetchSummary(tok)]);
            if (sessionRef.current !== tok) return;
            setScreen((cur) => (cur === 's-waiting' || cur === 's-login' ? 's-arena' : cur));
          }
        } else if (['scheduled', 'intermission', 'ended'].includes(r?.status)) {
          setChallenges([]);
          setSelectedDetail(null);
          setScreen((cur) => (cur === 's-arena' ? 's-waiting' : cur));
        }
      } catch (err) {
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
        if (!data) {
          setAnnouncement(null);
          prevAnnouncementIdRef.current = null;
          return;
        }
        setAnnouncement(data);
        if (
          prevAnnouncementIdRef.current !== undefined &&
          prevAnnouncementIdRef.current !== data.id
        ) {
          showPopup('New organizer announcement received — check the notification bell.', 'info');
        }
        prevAnnouncementIdRef.current = data.id;
      } catch (err) {
        await handleTeamApiError(err, tok);
      }
    },
    [handleTeamApiError, showPopup]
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

  // 1-second local countdown timer synced to serverTime
  useEffect(() => {
    const computeRemaining = () => {
      if (!roundState) return ROUND_SECONDS;
      const now = Date.now() + serverOffsetMs;
      if (roundState.status === 'running' && roundState.endsAt) {
        return Math.max(0, Math.round((Date.parse(roundState.endsAt) - now) / 1000));
      }
      if (roundState.status === 'paused' && roundState.endsAt && roundState.pausedAt) {
        return Math.max(
          0,
          Math.round((Date.parse(roundState.endsAt) - Date.parse(roundState.pausedAt)) / 1000)
        );
      }
      if (roundState.status === 'intermission' && roundState.intermissionEndsAt) {
        return Math.max(
          0,
          Math.round((Date.parse(roundState.intermissionEndsAt) - now) / 1000)
        );
      }
      if (roundState.status === 'ended') return 0;
      return ROUND_SECONDS;
    };

    setRemaining(computeRemaining());
    const id = setInterval(() => {
      setRemaining(computeRemaining());
      if (roundState?.status === 'running') {
        setOxy((prev) => Math.max(0, prev - 0.05));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [roundState, serverOffsetMs, initialServerNow]);

  // Cooldown countdown for 429 rate_limited
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = setTimeout(() => setCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldownSeconds]);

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
              const key = `${team?.id}:${activeChallengeId}:${activeLang}`;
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

      const step = async () => {
        try {
          const verdict = await teamApi.submission(tok, submissionId);
          if (sessionRef.current !== tok) return;
          setActiveVerdict(verdict);

          if (verdict.status === 'queued' || verdict.status === 'running') {
            verdictPollTimerRef.current = setTimeout(step, 1500);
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
            await Promise.all([fetchChallenges(tok), fetchSummary(tok), fetchLeaderboard(tok)]);
          } else if (verdict.status === 'internal_error') {
            setNotice('Judging was temporarily unavailable. No wrong-attempt penalty.');
            showPopup('Judging was temporarily unavailable. No penalty was applied.');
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
            verdictPollTimerRef.current = setTimeout(step, 2000);
          } else {
            setSubmitting(false);
          }
        }
      };

      step();
    },
    [fetchChallenges, fetchLeaderboard, fetchSummary, handleTeamApiError, showPopup]
  );

  useEffect(() => {
    if (!token) return;
    try {
      const raw = localStorage.getItem(PENDING_SUB_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw);
      if (pending?.submissionId) {
        setSubmitting(true);
        setActiveVerdict({ id: pending.submissionId, status: 'queued' });
        pollVerdict(token, pending.submissionId);
      }
    } catch {}
  }, [token, pollVerdict]);

  // Handlers
  async function handleTeamLogin(teamNameInput, accessCodeInput) {
    const res = await teamApi.login(teamNameInput, accessCodeInput);
    const nextToken = res.token;
    const nextTeam = res.team;
    sessionRef.current = nextToken;
    setToken(nextToken);
    setTeam(nextTeam);
    setScreen('s-waiting');
    try {
      localStorage.setItem('bughunt.role', 'team');
      localStorage.setItem(SESSION_KEY, JSON.stringify({ token: nextToken, team: nextTeam }));
    } catch {}
    window.scrollTo({ top: 0 });
  }

  async function handleLockLanguage(chosenLang) {
    if (!token) return;
    try {
      const updatedTeam = await teamApi.setLanguage(token, chosenLang);
      if (sessionRef.current !== token) return;
      setTeam(updatedTeam);
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ token, team: updatedTeam }));
      } catch {}
      const info = LANGUAGE_MAP[updatedTeam.language || chosenLang];
      showPopup(`🔒 ${info?.name || chosenLang} locked in. Waiting for organizers…`, 'info');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === 'language_already_selected') {
        const me = await teamApi.me(token);
        if (sessionRef.current !== token) return;
        setTeam(me);
        try {
          localStorage.setItem(SESSION_KEY, JSON.stringify({ token, team: me }));
        } catch {}
        return;
      }
      throw err;
    }
  }

  function handleSelectTab(nextId) {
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

    const draftKey = `${team.id}:${curChallenge.id}:${team.language}`;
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
        delete map[`${team.id}:${curChallenge.id}:${team.language}`];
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
    if (!token || !curChallenge || !team?.language || submitting || cooldownSeconds > 0) return;

    let payload = null;
    try {
      const existingRaw = localStorage.getItem(PENDING_SUB_KEY);
      const existing = existingRaw ? JSON.parse(existingRaw) : null;
      if (
        existing &&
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
        localStorage.setItem(PENDING_SUB_KEY, JSON.stringify(payload));
      } catch {}
    }

    setSubmitting(true);
    setNotice('');
    setActiveVerdict({ id: 'pending', status: 'queued' });

    try {
      const receipt = await teamApi.submit(token, payload);
      if (sessionRef.current !== token) return;
      try {
        localStorage.setItem(
          PENDING_SUB_KEY,
          JSON.stringify({ ...payload, submissionId: receipt.submissionId })
        );
      } catch {}
      setActiveVerdict({ id: receipt.submissionId, status: receipt.status || 'queued' });
      pollVerdict(token, receipt.submissionId);
    } catch (err) {
      setSubmitting(false);
      setActiveVerdict(null);
      if (err instanceof ApiError && err.status === 429) {
        const waitSec = err.retryAfterSeconds || 8;
        setCooldownSeconds(waitSec);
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
    announcement && announcement.id !== readAnnouncementId
  );

  return (
    <div className="signal-app" data-palette={palette}
      data-drift-rescue={screen === 's-arena' && roundState?.roundNo === 2}>
      {screen !== 's-login' && screen !== 's-waiting' && <SpaceBackdrop isGame />}
      <ConfettiBurst burstKey={burstKey} />

      <div key={introKey} className="signal-intro" aria-hidden="true">
        <div className="signal-intro-inner">
          <strong className="signal-intro-mark">✳</strong>
          <strong className="signal-intro-title">Bug Hunt</strong>
          <small>Acquiring courier signal</small>
          <span className="signal-intro-line" />
        </div>
      </div>
      <div className="page signal-page">
        <TopBar
          activeScreen={screen}
          onSelectTab={handleSelectTab}
          teamName={team?.name}
          lockedLangName={lockedLangName}
          onSignOut={handleLogout}
          signingOut={loggingOut}
          showArena={['running', 'paused'].includes(roundState?.status)}
          announcement={announcement}
          hasUnreadAnnouncement={hasUnreadAnnouncement}
          onMarkAnnouncementRead={markAnnouncementRead}
        />

        <main>
          <AnimatePresence mode="wait">
            {(screen === 's-login' || screen === 's-waiting') && (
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
                oxy={oxy}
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
                announcement={announcement}
                hasUnreadAnnouncement={hasUnreadAnnouncement}
                onMarkAnnouncementRead={markAnnouncementRead}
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

            {screen === 's-board' && (
              <LeaderboardScreen
                key="s-board"
                rows={leaderboardRows}
                teamId={team?.id}
                teamName={team?.name}
                roundNo={roundState?.roundNo || 1}
                remainingSeconds={remaining}
                error={leaderboardErr}
              />
            )}
          </AnimatePresence>
        </main>
        <footer className="signal-footer">
          <span className="signal-eyebrow" style={{ margin: 0 }}>Bug Hunt · Protocol Zero-G</span>
          <button
            type="button"
            className="signal-quiet"
            onClick={() => setIntroKey((k) => k + 1)}
          >
            Replay intro
          </button>
        </footer>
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
  );
}
