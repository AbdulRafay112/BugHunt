'use client';

import { useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { LANGUAGE_MAP, fmtTime } from '@/lib/gameData';

const tokenPattern = /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:class|def|return|if|else|for|while|public|private|protected|static|void|int|double|float|boolean|bool|new|final|import|extends|super|this|self|const|true|false|True|False|None|null|break|continue)\b|\b\d+(?:\.\d+)?\b)/g;

const QUESTIONS_PER_LEVEL = 5;
const LEVEL_NAMES = ['Foundation diagnostics', 'System anomalies', 'Core faults'];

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
    case 'sending':
      return 'Sending…';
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

function isQuestionSolved(challenge) {
  return challenge.status === 'solved' || challenge.status === 'accepted';
}

export default function ArenaScreen({
  roundNo,
  roundStatus,
  remainingSeconds,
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
  const codeRef = useRef(null);
  const skipNextIndent = useRef(false);
  const paintRef = useRef(null);
  const shownVerdict = useRef(null);
  const advanceRef = useRef(onSelectRoom);
  const reduceMotion = useReducedMotion();
  const isRepair = roundNo === 2;
  const questions = useMemo(() => rooms.flatMap((room, roomIndex) =>
    room.challenges.map((challenge, questionIndex) => ({ challenge, roomIndex, questionIndex }))
  ).sort((a, b) => a.challenge.position - b.challenge.position)
    .map((question, index) => ({ ...question, number: index + 1 })), [rooms]);
  const solvedCount = questions.filter(({ challenge }) => isQuestionSolved(challenge)).length;
  const progress = questions.length ? Math.round(100 * solvedCount / questions.length) : 0;
  const paintedLines = useMemo(() => codeValue.split('\n').map(line => coloredCode(line || '\u200b')), [codeValue]);

  const curRoom = rooms[currentRoomIndex] || { name: 'Sector', challenges: [] };
  const roomChallenges = curRoom.challenges || [];
  const curSummary = roomChallenges[qIdx] || roomChallenges[0] || null;
  const currentNumber = questions.find(({ challenge }) => challenge.id === curSummary?.id)?.number ?? 0;
  const previousQuestion = questions.findLast(({ challenge, number }) =>
    number < currentNumber && challenge.status !== 'locked');
  const nextQuestion = questions.find(({ challenge, number }) =>
    number > currentNumber && challenge.status !== 'locked');

  const levelSlotCount = LEVEL_NAMES.length * QUESTIONS_PER_LEVEL;
  const repairLevelIndex = Math.floor(Math.max(0, currentNumber - 1) / QUESTIONS_PER_LEVEL);
  const levelIndexes = isRepair ? [repairLevelIndex] : LEVEL_NAMES.map((_, index) => index);
  const questionGroups = levelIndexes.map(index => {
    const title = `Level ${String(index + 1).padStart(2, '0')}`;
    return {
      title: isRepair ? title : `${title} · ${LEVEL_NAMES[index]}`,
      slots: Array.from({ length: QUESTIONS_PER_LEVEL }, (_, offset) => {
        const number = index * QUESTIONS_PER_LEVEL + offset + 1;
        return questions[number - 1] ?? { number };
      }),
    };
  });
  if (!isRepair && questions.length > levelSlotCount) {
    questionGroups.push({ title: 'Additional questions', slots: questions.slice(levelSlotCount) });
  }

  const isSolved =
    curSummary?.status === 'solved' ||
    curSummary?.status === 'accepted' ||
    (activeVerdict?.status === 'accepted' && activeVerdict.challengeId === curSummary?.id);
  const isPaused = roundStatus === 'paused';
  const isJudging =
    submitting ||
    activeVerdict?.status === 'queued' ||
    activeVerdict?.status === 'running';

  const langInfo = LANGUAGE_MAP[lang] || { name: lang };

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
    if (!isRepair || acceptedRoomIndex < 0 || shownVerdict.current === activeVerdict.id) return;
    if (nextRoomIndex < 0) {
      shownVerdict.current = activeVerdict.id;
      return;
    }
    const timer = setTimeout(() => {
      shownVerdict.current = activeVerdict.id;
      const nextRepairIndex = rooms[nextRoomIndex].challenges.findIndex(item => !isQuestionSolved(item));
      advanceRef.current(nextRoomIndex, Math.max(0, nextRepairIndex));
    }, reduceMotion ? 700 : 2100);
    return () => {
      clearTimeout(timer);
    };
  }, [isRepair, acceptedRoomIndex, nextRoomIndex, activeVerdict, reduceMotion, rooms]);

  function handleEditorKeyDown(event) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      skipNextIndent.current = true;
      return;
    }
    const skipIndent = skipNextIndent.current;
    skipNextIndent.current = false;
    const editor = event.currentTarget;
    const { value, selectionStart, selectionEnd } = editor;
    let insertion;
    if (event.key === 'Tab' && !event.shiftKey && !skipIndent) {
      insertion = '    ';
    } else if (event.key === 'Enter' && !event.shiftKey) {
      const lineStart = value.slice(0, selectionStart).lastIndexOf('\n') + 1;
      const beforeCursor = value.slice(lineStart, selectionStart);
      const indent = beforeCursor.match(/^[\t ]*/)[0];
      const opensPythonBlock = lang === 'python' && beforeCursor.trimEnd().endsWith(':');
      insertion = '\n' + indent + (opensPythonBlock ? '    ' : '');
    } else {
      return;
    }
    event.preventDefault();
    editor.setRangeText(insertion, selectionStart, selectionEnd, 'end');
    onChangeCode(editor.value);
  }

  function handleScroll() {
    if (paintRef.current && codeRef.current) {
      paintRef.current.scrollTop = codeRef.current.scrollTop;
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
    editor.scrollTop = Math.max(0, (paintRef.current?.children[row]?.offsetTop ?? 0) - 3 * lineHeight);
    handleScroll();
  }

  const verdictClass =
    activeVerdict?.status === 'accepted'
      ? 'pass'
      : activeVerdict && !['sending', 'queued', 'running'].includes(activeVerdict.status)
      ? 'fail'
      : '';

  const sampleTests = selectedDetail?.sampleTests || [];

  return (
    <motion.section
      className={`screen${isRepair ? ' courier-arena' : ''}`}
      id="s-arena"
      aria-labelledby="roundLabel"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="split zero-arena-grid">
        <div className="card zero-arena-workspace">
          <header className="zero-arena-clock">
            <div className="label" id="roundLabel">Round {String(roundNo).padStart(2, '0')} · {curRoom.name}</div>
            <div className="zero-arena-time">
              <span className="muted" id="arena-time-label">{isPaused ? 'Round paused' : 'Time left'}</span>
              <span className={`timer ${remainingSeconds <= 300 ? 'low' : ''}`} id="timer" role="timer" aria-labelledby="arena-time-label">
                {fmtTime(remainingSeconds)}
              </span>
            </div>
          </header>

          {!isPaused && roundStatus === 'running' && (
            <p className="signal-arena-rule">Keep this tab visible during the round. The first switch earns a warning. The second disqualifies your team.</p>
          )}

          {isPaused && (
            <div className="admin-alert error" style={{ marginBottom: 14 }}>
              Round is paused. You may continue editing your draft, but Submit is disabled until organizers resume.
            </div>
          )}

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
              <nav className="qnav" aria-label="Question navigation">
                <button
                  id="prevQ"
                  type="button"
                  aria-label="Previous question"
                  disabled={!previousQuestion}
                  onClick={() => onSelectRoom(previousQuestion.roomIndex, previousQuestion.questionIndex)}
                >
                  ← Prev
                </button>
                <span className="muted" id="qCount">
                  {currentNumber
                    ? `Question ${currentNumber} of ${questions.length}`
                    : 'No questions loaded'}
                </span>
                <button
                  id="nextQ"
                  type="button"
                  aria-label="Next question"
                  disabled={!nextQuestion}
                  onClick={() => onSelectRoom(nextQuestion.roomIndex, nextQuestion.questionIndex)}
                >
                  Next →
                </button>
              </nav>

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
                const itemSolved = isQuestionSolved(item);
                const itemNumber = questions.find(({ challenge }) => challenge.id === item.id)?.number;
                const active = i === qIdx;
                return (
                  <motion.button
                    key={item.id}
                    whileTap={{ scale: 0.94 }}
                    className={`chip ${active ? 'on' : ''} ${itemSolved ? 'solved' : ''}`}
                    type="button"
                    disabled={item.status === 'locked'}
                    onClick={() => onSelectQuestion(i)}
                  >
                    {itemSolved ? '✓ ' : ''}Q{itemNumber}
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
                  {selectedDetail?.statement && (
                    <details className="drift-repair-hint" open>
                      <summary>Problem, input, output, and constraints</summary>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{selectedDetail.statement}</p>
                    </details>
                  )}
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

            <div className="drift-editor-head">
              <span>{({ cpp: 'main.cpp', java: 'Main.java', python: 'main.py' })[lang] || 'Repair code'}</span>
              {isRepair ? (
                <button type="button" className="secondary-btn" disabled={!curSummary || loadingDetail} onClick={handleJumpToRepair}>
                  Jump to repair
                </button>
              ) : <span>{langInfo.name} · {paintedLines.length} {paintedLines.length === 1 ? 'line' : 'lines'}</span>}
            </div>
            <div className="editor-wrap courier-editor">
              <div className="courier-edit-layer">
                <pre ref={paintRef} className="courier-code-paint" aria-hidden="true">
                  {paintedLines.map((line, index) => <span className="courier-code-line" data-line={index + 1} key={index}>{line}</span>)}
                </pre>
                <textarea
                  ref={codeRef}
                  id="code"
                  className="code-editor"
                  wrap="soft"
                  spellCheck={false}
                  autoCapitalize="off"
                  aria-label="Code editor"
                  aria-description="Tab indents. Press Escape then Tab to move focus out of the editor."
                  value={codeValue}
                  disabled={!curSummary || loadingDetail}
                  onScroll={handleScroll}
                  onKeyDown={handleEditorKeyDown}
                  onBlur={() => { skipNextIndent.current = false; }}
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
                {selectedDetail?.id === curSummary?.id && selectedDetail?.demoAnswer && (
                  <button className="secondary-btn" type="button" disabled={loadingDetail || isJudging}
                    onClick={() => {
                      onChangeCode(selectedDetail.demoAnswer);
                      codeRef.current?.focus();
                    }}>
                    Load demo answer
                  </button>
                )}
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
                    : isRepair ? 'Submit repair' : 'Submit solution'}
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

          </div>

        </div>

        <aside className="zero-arena-sidebar" aria-label="Mission telemetry and question bank">
          <section className="card zero-telemetry">
            <div className="zero-telemetry-heading">
              <div>
                <div className="label">{isRepair ? 'Core Meltdown' : 'Hull Breach Triage'}</div>
                <h2>Mission telemetry</h2>
              </div>
              <div className="zero-progress" style={{ '--progress': `${progress}%` }} aria-label={`${progress}% solved`}>
                <span>{progress}%</span>
              </div>
            </div>
            <div className="stats">
              <div className="stat"><div className="k">Wrong</div><div className="v" id="wrongCount">{wrong}</div></div>
              <div className="stat"><div className="k">Points</div><div className="v" id="pointsCount">{points}</div></div>
            </div>
          </section>

          <details className="card zero-question-bank" open>
            <summary>Round {roundNo} question bank · {solvedCount} of {questions.length} solved</summary>
            {questionGroups.map(({ title, slots }) => (
              <div className="zero-question-group" key={slots[0]?.number ?? title}>
                <h3>{title} <span>{slots.filter(({ challenge }) => challenge && isQuestionSolved(challenge)).length} of {slots.length} solved</span></h3>
                <div className="zero-question-list">
                  {slots.map(({ challenge, roomIndex, questionIndex, number }) => {
                    const isLocked = challenge?.status === 'locked';
                    return (
                      <button key={number} type="button" disabled={!challenge || isLocked}
                        aria-current={currentNumber === number ? 'true' : undefined}
                        title={challenge?.title} onClick={() => onSelectRoom(roomIndex, questionIndex)}>
                        <span>Q{number}</span>
                        <small>{!challenge ? 'TBD' : isLocked ? 'Locked' : isQuestionSolved(challenge) ? 'Solved' : challenge.difficulty || 'Open'}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </details>
        </aside>
      </div>
    </motion.section>
  );
}
