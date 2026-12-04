'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { LANGUAGE_MAP, buildRound1Levels, fmtTime } from '@/lib/gameData';
import ShipMap from './ShipMap';
import CourierPanel from './CourierPanel';

const tokenPattern = /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:class|def|return|if|else|for|while|public|private|protected|static|void|int|double|float|boolean|bool|new|final|import|extends|super|this|self|const|true|false|True|False|None|null|break|continue)\b|\b\d+(?:\.\d+)?\b)/g;

function coloredCode(source) {
  return source.split(tokenPattern).map((part, index) => {
    if (index % 2 === 0) return part;
    const kind = part.startsWith('//') || part.startsWith('#') ? 'comment'
      : /^['"]/.test(part) ? 'string' : /^\d/.test(part) ? 'number' : 'keyword';
    return <span key={index} className={`courier-code-${kind}`}>{part}</span>;
  });
}

function formatVerdictStatus(status) {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'running':
      return 'Judging…';
    case 'accepted':
      return 'Accepted';
    case 'wrong_answer':
      return 'Wrong Answer';
    case 'compile_error':
      return 'Compile Error';
    case 'runtime_error':
      return 'Runtime Error';
    case 'time_limit':
      return 'Time Limit Exceeded';
    case 'internal_error':
      return 'Judging Temporarily Unavailable';
    default:
      return status || 'Pending';
  }
}

export default function ArenaScreen({
  roundNo,
  driftSkyHost,
  roundStatus,
  remainingSeconds,
  oxy,
  points,
  wrong,
  rooms,
  currentRoomIndex,
  qIdx,
  selectedDetail,
  loadingDetail,
  codeValue,
  lang,
  mascotText,
  cheerCount,
  activeVerdict,
  recentVerdicts,
  submitting,
  cooldownSeconds,
  draftStatus,
  notice,
  onSelectRoom,
  onSelectQuestion,
  onChangeCode,
  onResetCode,
  onSubmit,
}) {
  const [bankOpen, setBankOpen] = useState(true);
  const [handoffTargetName, setHandoffTargetName] = useState('');
  const gutterRef = useRef(null);
  const codeRef = useRef(null);
  const paintRef = useRef(null);
  const sceneRef = useRef(null);
  const shownVerdict = useRef(null);
  const advanceRef = useRef(onSelectRoom);
  const reduceMotion = useReducedMotion();
  const isRepair = roundNo === 2;
  const showCourier = isRepair && rooms.length > 0;
  const painted = useMemo(() => isRepair ? coloredCode(codeValue || '') : null, [isRepair, codeValue]);
  const round1Levels = useMemo(() => (isRepair ? [] : buildRound1Levels(rooms)), [isRepair, rooms]);

  const curRoom = rooms[currentRoomIndex] || { name: 'Sector', challenges: [] };
  const roomChallenges = curRoom.challenges || [];
  const curSummary = roomChallenges[qIdx] || roomChallenges[0] || null;

  const isSolved =
    curSummary?.status === 'solved' ||
    curSummary?.status === 'accepted' ||
    (activeVerdict?.status === 'accepted' && activeVerdict.challengeId === curSummary?.id);
  const isPaused = roundStatus === 'paused';
  const isJudging =
    submitting ||
    activeVerdict?.status === 'queued' ||
    activeVerdict?.status === 'running';

  const lineCount = Math.max(1, (codeValue || '').split('\n').length);
  const linesText = Array.from({ length: lineCount }, (_, i) => i + 1).join('\n');
  const langInfo = LANGUAGE_MAP[lang] || { name: lang };

  const totalChallenges = rooms.reduce((acc, r) => acc + r.challenges.length, 0);
  const totalSolved = rooms.reduce(
    (acc, r) =>
      acc + r.challenges.filter((c) => c.status === 'solved' || c.status === 'accepted').length,
    0
  );
  const acceptedRoomIndex = activeVerdict?.status === 'accepted'
    ? rooms.findIndex(room => room.cleared && room.challenges.some(item => item.id === activeVerdict.challengeId))
    : -1;
  const nextRoomIndex = acceptedRoomIndex < 0 ? -1 : rooms.findIndex(room => !room.cleared);

  useEffect(() => {
    advanceRef.current = onSelectRoom;
  }, [onSelectRoom]);

  useEffect(() => {
    if (isRepair) window.scrollTo({ top: 0 });
  }, [isRepair]);

  useEffect(() => {
    if (!showCourier || acceptedRoomIndex < 0 || shownVerdict.current === activeVerdict.id) return;
    sceneRef.current?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'nearest' });
    if (nextRoomIndex < 0) {
      shownVerdict.current = activeVerdict.id;
      setHandoffTargetName('');
      return;
    }
    setHandoffTargetName(rooms[nextRoomIndex]?.name || 'next system');
    const timer = setTimeout(() => {
      shownVerdict.current = activeVerdict.id;
      setHandoffTargetName('');
      const nextQuestion = rooms[nextRoomIndex].challenges.findIndex(item => !['solved', 'accepted'].includes(item.status));
      advanceRef.current(nextRoomIndex, Math.max(0, nextQuestion));
    }, reduceMotion ? 700 : 2100);
    return () => {
      clearTimeout(timer);
      setHandoffTargetName('');
    };
  }, [showCourier, acceptedRoomIndex, nextRoomIndex, activeVerdict, reduceMotion, rooms]);

  function handleScroll() {
    if (gutterRef.current && codeRef.current) {
      gutterRef.current.scrollTop = codeRef.current.scrollTop;
    }
    if (paintRef.current && codeRef.current) {
      paintRef.current.scrollTop = codeRef.current.scrollTop;
      paintRef.current.scrollLeft = codeRef.current.scrollLeft;
    }
  }

  function handleJumpToRepair() {
    const editor = codeRef.current;
    if (!editor || !codeValue) return;
    const markerIdx = codeValue.search(/\/\/\s*Repair|#\s*Repair|TODO/i);
    let targetIdx = markerIdx;
    if (markerIdx >= 0) {
      const nextLine = codeValue.indexOf('\n', markerIdx);
      if (nextLine >= 0 && nextLine + 1 < codeValue.length) targetIdx = nextLine + 1;
    } else {
      const methodIdx = codeValue.search(/\b(request|choose|allocate|def\s+\w+|public\s+\w+)\s*\(/);
      if (methodIdx >= 0) targetIdx = methodIdx;
    }
    if (targetIdx < 0) targetIdx = codeValue.search(/\S/);
    if (targetIdx < 0) return;
    editor.focus();
    const endIdx = codeValue.indexOf('\n', targetIdx);
    editor.setSelectionRange(targetIdx, endIdx < 0 ? codeValue.length : endIdx);
    const row = codeValue.slice(0, targetIdx).split('\n').length - 1;
    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 22;
    editor.scrollTop = Math.max(0, row - 3) * lineHeight;
    handleScroll();
  }

  const verdictClass =
    activeVerdict?.status === 'accepted'
      ? 'pass'
      : activeVerdict && !['queued', 'running'].includes(activeVerdict.status)
      ? 'fail'
      : '';

  const sampleTests = selectedDetail?.sampleTests || [];

  return (
    <motion.section
      className={`screen${isRepair ? ' courier-arena' : ''}`}
      id="s-arena"
      aria-labelledby={isRepair ? 'drift-rescue-title' : 't-arena'}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      {isRepair ? (
        <header className="drift-rescue-header">
          <div>
            <p className="signal-eyebrow">Round 2 · Ship repair</p>
            <h1 id="drift-rescue-title">Drift Rescue</h1>
            <p className="drift-rescue-intro">Repair the courier in 60 minutes. Each accepted fix moves you to the next system.</p>
          </div>
          <div className="drift-rescue-clock" role="timer" aria-label="Round time remaining">
            <strong>{fmtTime(remainingSeconds)}</strong>
            <span>{isPaused ? 'Paused' : 'Time remaining'}</span>
          </div>
        </header>
      ) : <div className="arena-head">
        <div>
          <div className="label" id="roundLabel">
            Round {String(roundNo || 1).padStart(2, '0')} · {curRoom.name}
            {isPaused ? ' · PAUSED' : ''}
          </div>
          <div className={`timer ${remainingSeconds <= 300 ? 'low' : ''}`} id="timer">
            {fmtTime(remainingSeconds)}
          </div>
          <div className="muted">
            {isPaused ? 'Round paused by organizers' : 'Time left in this round'}
          </div>
        </div>

        <div className="stats">
          <div className="stat oxygen">
            <div className="k">Oxygen</div>
            <div className="bar" aria-hidden="true">
              <div id="oxyBar" style={{ width: `${oxy}%` }} />
            </div>
            <div className="v" id="oxyVal">
              {Math.round(oxy)}%
            </div>
          </div>
          <div className="stat">
            <div className="k">Points</div>
            <motion.div
              key={points}
              initial={{ scale: 1.3, color: '#7cf0b5' }}
              animate={{ scale: 1, color: '#f3eefe' }}
              transition={{ duration: 0.3 }}
              className="v"
              id="pointsCount"
            >
              {points}
            </motion.div>
          </div>
          <div className="stat">
            <div className="k">Wrong</div>
            <motion.div
              key={wrong}
              initial={{ scale: 1.35, color: '#ff7a9a' }}
              animate={{ scale: 1, color: '#f3eefe' }}
              transition={{ duration: 0.3 }}
              className="v"
              id="wrongCount"
            >
              {wrong}
            </motion.div>
          </div>
        </div>
      </div>}

      {!isPaused && roundStatus === 'running' && (
        <p className="signal-arena-rule">Keep this tab visible during the round. The first switch earns a warning. The second disqualifies your team.</p>
      )}

      {isPaused && (
        <div className="admin-alert error" style={{ marginBottom: 14 }}>
          Round is paused. You may continue editing your draft, but Submit is disabled until organizers resume.
        </div>
      )}

      <div className="split">
        <div className="card" id="editorCard">
          <div className="mascot" id="mascot">
            <motion.img
              key={cheerCount}
              className="mascot-img"
              src="/assets/astronaut-dab.png"
              alt=""
              animate={
                cheerCount > 0
                  ? { y: [0, -16, 0, -12, 0], rotate: [0, -10, 6, -6, 0] }
                  : { y: [0, -4, 0] }
              }
              transition={
                cheerCount > 0
                  ? { duration: 0.85, ease: 'easeInOut' }
                  : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
              }
            />
            <AnimatePresence mode="wait">
              <motion.div
                key={mascotText}
                initial={{ opacity: 0, y: 4, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22 }}
                className="bubble"
                id="bubble"
              >
                {mascotText}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mission">
            {(!isRepair || roomChallenges.length > 1) && <div className="qnav">
              <button
                id="prevQ"
                type="button"
                aria-label="Previous question"
                disabled={qIdx === 0}
                onClick={() => qIdx > 0 && onSelectQuestion(qIdx - 1)}
              >
                ← Prev
              </button>
              <span className="muted" id="qCount">
                {roomChallenges.length > 0
                  ? `Question ${qIdx + 1} of ${roomChallenges.length}`
                  : 'No questions loaded'}
              </span>
              <button
                id="nextQ"
                type="button"
                aria-label="Next question"
                disabled={qIdx >= roomChallenges.length - 1}
                onClick={() => qIdx < roomChallenges.length - 1 && onSelectQuestion(qIdx + 1)}
              >
                Next →
              </button>
            </div>}

            {!isRepair && <div
              className="lang-locked-pill"
              title="Language locked before round start"
              aria-label={`Locked language: ${langInfo.name}`}
            >
              🔒 {langInfo.name}
            </div>}
          </div>

          {(!isRepair || roomChallenges.length > 1) && <div className="qnav" id="chips" style={{ marginBottom: 8 }}>
            {roomChallenges.map((item, i) => {
              const itemSolved = item.status === 'solved' || item.status === 'accepted';
              const active = i === qIdx;
              return (
                <motion.button
                  key={item.id}
                  whileTap={{ scale: 0.94 }}
                  className={`chip ${active ? 'on' : ''} ${itemSolved ? 'solved' : ''}`}
                  type="button"
                  onClick={() => onSelectQuestion(i)}
                >
                  {itemSolved ? '✓ ' : ''}Q{i + 1}
                </motion.button>
              );
            })}
          </div>}

          {loadingDetail ? (
            <div className="muted" style={{ padding: '18px 0' }}>
              Loading challenge & saved draft…
            </div>
          ) : curSummary ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={curSummary.id}
                initial={{ opacity: 0, x: isRepair && !reduceMotion ? 24 : 0, y: isRepair ? 0 : 6 }}
                animate={{ opacity: 1, x: 0, y: 0 }}
                exit={{ opacity: 0, x: isRepair && !reduceMotion ? -16 : 0, y: isRepair ? 0 : -6 }}
                transition={{ duration: 0.18 }}
              >
                {isRepair && <p className="drift-repair-level">Repair {currentRoomIndex + 1} of {rooms.length} · {curRoom.name}</p>}
                <div className={isRepair ? 'drift-repair-title' : undefined} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <h2 id="qTitle" style={{ marginBottom: 4 }}>
                    {selectedDetail?.title || curSummary.title}
                  </h2>
                  {!isRepair && <span className="muted" style={{ fontFamily: 'var(--mono)', fontSize: '0.8rem' }}>
                    {curSummary.difficulty ? `${curSummary.difficulty} · ` : ''}
                    {curSummary.points ?? 0} pts
                  </span>}
                </div>
                <p className="prompt" id="qPrompt">
                  {selectedDetail?.story || selectedDetail?.expectedBehavior || 'Fix the bug in this code and submit.'}
                </p>
                {isRepair && (
                  <div className="drift-repair-guide">
                    <h3>What to do</h3>
                    <ol>
                      <li>{selectedDetail?.expectedBehavior || 'Find and fix the fault in the supplied code.'}</li>
                      <li>Check the public example, then submit your repair.</li>
                    </ol>
                  </div>
                )}
                {isRepair && sampleTests[0] && (
                  <>
                    <p className="drift-repair-example">
                      <strong>Example</strong> <code>{sampleTests[0].input}</code> → <code>{sampleTests[0].expectedOutput}</code>
                    </p>
                    <details className="drift-repair-hint">
                      <summary>Show a hint</summary>
                      <p>Trace the starter code with the example input. Find the first place its result differs from what the repair brief expects.</p>
                    </details>
                  </>
                )}
                {!isRepair && selectedDetail?.story && selectedDetail?.expectedBehavior ? (
                  <p className="prompt" style={{ marginTop: 0, color: 'var(--accent-2)' }}>
                    <strong>Expected:</strong> {selectedDetail.expectedBehavior}
                  </p>
                ) : null}
              </motion.div>
            </AnimatePresence>
          ) : (
            <p className="muted">Waiting for round challenges…</p>
          )}

          {isRepair && (
            <div className="drift-editor-head">
              <span>{({ cpp: 'main.cpp', java: 'Main.java', python: 'main.py' })[lang] || 'Repair code'} · {langInfo.name}</span>
              <button type="button" className="secondary-btn" disabled={!curSummary || loadingDetail} onClick={handleJumpToRepair}>
                Jump to repair
              </button>
            </div>
          )}
          <div className={`editor-wrap${isRepair ? ' courier-editor' : ''}`}>
            <div className="gutter" ref={gutterRef} id="gutter" aria-hidden="true">
              {linesText}
            </div>
            <div className="courier-edit-layer">
              {isRepair && <pre ref={paintRef} className="courier-code-paint" aria-hidden="true">{painted}{'\n'}</pre>}
              <textarea
              ref={codeRef}
              id="code"
              className="code-editor"
              spellCheck={false}
              autoCapitalize="off"
              aria-label="Code editor"
              value={codeValue}
              disabled={!curSummary || loadingDetail}
              onScroll={handleScroll}
              onChange={(e) => onChangeCode(e.target.value)}
              />
            </div>
          </div>

          <div className="actions">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <motion.button
                whileTap={{ scale: 0.96 }}
                className="secondary-btn"
                id="resetBtn"
                type="button"
                disabled={!curSummary || loadingDetail}
                onClick={onResetCode}
              >
                Reset code
              </motion.button>
            </div>
            <div className="action-right">
              {draftStatus ? (
                <span className="muted" style={{ fontSize: '0.78rem', fontFamily: 'var(--mono)' }}>
                  {draftStatus}
                </span>
              ) : null}
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                className="primary submit-btn"
                id="submitBtn"
                type="button"
                disabled={!curSummary || loadingDetail || roundStatus !== 'running' || remainingSeconds <= 0 ||
                  isJudging || cooldownSeconds > 0 || (isRepair && isSolved)}
                onClick={onSubmit}
              >
                {cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s`
                  : isJudging
                  ? formatVerdictStatus(activeVerdict?.status || 'queued')
                  : isSolved
                  ? 'Solved ✓'
                  : isRepair ? 'Submit repair' : 'Submit fix'}
              </motion.button>
            </div>
          </div>

          <div className="notice" id="notice" role="status">
            {notice}
          </div>

          {/* Verdict & sample test cases (no hidden inputs/expected outputs) */}
          <div className="results" id="results">
            {activeVerdict && (
              <motion.div
                key={`${activeVerdict.id}-${activeVerdict.status}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`test ${verdictClass}`}
              >
                <div>
                  <strong>{formatVerdictStatus(activeVerdict.status)}</strong>
                  {activeVerdict.message ? (
                    <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                      {activeVerdict.message}
                    </div>
                  ) : null}
                </div>
                <span className="tag">
                  {typeof activeVerdict.passedTests === 'number' && typeof activeVerdict.totalTests === 'number'
                    ? `${activeVerdict.passedTests}/${activeVerdict.totalTests} tests`
                    : activeVerdict.status}
                  {activeVerdict.pointsAwarded ? ` · +${activeVerdict.pointsAwarded} pts` : ''}
                </span>
              </motion.div>
            )}

            {sampleTests.slice(isRepair ? 1 : 0).map((st, idx) => (
              <div className="test" key={idx}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: '0.82rem' }}>
                  Sample {idx + (isRepair ? 2 : 1)} · Input: <code>{st.input}</code> → Output: <code>{st.expectedOutput}</code>
                </span>
                <span className="tag">Sample</span>
              </div>
            ))}

            {recentVerdicts.length > 0 && (
              <div className="muted" style={{ fontSize: '0.78rem', fontFamily: 'var(--mono)', marginTop: 2 }}>
                Last attempt: {formatVerdictStatus(recentVerdicts[0].status)}
                {typeof recentVerdicts[0].passedTests === 'number'
                  ? ` (${recentVerdicts[0].passedTests}/${recentVerdicts[0].totalTests})`
                  : ''}
              </div>
            )}
          </div>

          {!isRepair && (
            <div className="bank">
              <button
                className="bank-toggle"
                id="bankToggle"
                type="button"
                aria-expanded={bankOpen}
                onClick={() => setBankOpen((v) => !v)}
              >
                Round 1 Question Bank (Levels 1–3) · {totalSolved} of {totalChallenges} solved {bankOpen ? '▴' : '▾'}
              </button>

              <AnimatePresence initial={false}>
                {bankOpen && (
                  <motion.div
                    id="bankPanel"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    style={{ overflow: 'hidden' }}
                  >
                    {round1Levels.map((lvl) => {
                      const placeholders = lvl.items.every((item) => item.placeholder);
                      const doneCount = placeholders ? 0 : lvl.items.filter(
                        ({ challenge }) => challenge && (challenge.status === 'solved' || challenge.status === 'accepted')
                      ).length;

                      return (
                        <div className="bank-level" key={lvl.level}>
                          <div className="bank-title">
                            <span>{lvl.title}</span>
                            <span>
                              {doneCount} of {lvl.items.length} solved
                            </span>
                          </div>
                          <div className="bank-grid">
                            {lvl.items.map((item, j) => {
                              if (item.placeholder) return (
                                <div key={`placeholder-${lvl.level}-${item.slot}`} className="qbtn" aria-label={`Level ${lvl.level}, question ${item.slot} placeholder`} title="Question placeholder — content not added yet">
                                  Q{item.slot} · TBD
                                </div>
                              );
                              const ch = item.challenge;
                              const itemSolved =
                                ch.status === 'solved' || ch.status === 'accepted';
                              const isCurrent =
                                item.roomIndex === currentRoomIndex &&
                                item.questionIndex === qIdx;
                              return (
                                <button
                                  key={ch.id}
                                  className={`qbtn ${isCurrent ? 'on' : ''} ${
                                    itemSolved ? 'solved' : ''
                                  }`}
                                  type="button"
                                  title={`${ch.title} (${item.roomName} · ${ch.points ?? 0} pts)`}
                                  aria-label={`${ch.title} (${item.roomName})`}
                                  onClick={() => {
                                    if (item.roomIndex !== currentRoomIndex) {
                                      onSelectRoom(item.roomIndex, item.questionIndex);
                                    } else {
                                      onSelectQuestion(item.questionIndex);
                                    }
                                  }}
                                >
                                  {itemSolved ? '✓ ' : ''}
                                  Q{ch.position ?? j + 1}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {showCourier ? (
          <div className="courier-side" ref={sceneRef}>
            <CourierPanel
              skyHost={driftSkyHost}
              rooms={rooms}
              currentRoomIndex={currentRoomIndex}
              onSelectRoom={(index) => onSelectRoom(index, 0)}
              judging={isJudging}
              acceptedRoomIndex={acceptedRoomIndex}
              handoffTargetName={handoffTargetName}
            />
          </div>
        ) : <ShipMap
          rooms={rooms}
          currentRoomIndex={currentRoomIndex}
          onSelectRoom={(ri) => onSelectRoom(ri, 0)}
        />}
      </div>
    </motion.section>
  );
}
