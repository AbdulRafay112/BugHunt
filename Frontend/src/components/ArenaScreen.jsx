'use client';

import { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LANGUAGE_MAP, fmtTime } from '@/lib/gameData';
import ShipMap from './ShipMap';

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
  const [bankOpen, setBankOpen] = useState(false);
  const gutterRef = useRef(null);
  const codeRef = useRef(null);

  const curRoom = rooms[currentRoomIndex] || { name: 'Sector', challenges: [] };
  const roomChallenges = curRoom.challenges || [];
  const curSummary = roomChallenges[qIdx] || roomChallenges[0] || null;

  const isSolved =
    curSummary?.status === 'solved' ||
    curSummary?.status === 'accepted' ||
    activeVerdict?.status === 'accepted';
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

  function handleScroll() {
    if (gutterRef.current && codeRef.current) {
      gutterRef.current.scrollTop = codeRef.current.scrollTop;
    }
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
      className="screen"
      id="s-arena"
      role="tabpanel"
      aria-labelledby="t-arena"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="arena-head">
        <div>
          <div className="label" id="roundLabel">
            Round {String(roundNo || 1).padStart(2, '0')} ·{' '}
            {Number(roundNo) === 2 ? 'Core Meltdown' : 'Hull Breach'} · {curRoom.name}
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
      </div>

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
            <div className="qnav">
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
            </div>

            <div
              className="lang-locked-pill"
              title="Language locked before round start"
              aria-label={`Locked language: ${langInfo.name}`}
            >
              🔒 {langInfo.name}
            </div>
          </div>

          <div className="qnav" id="chips" style={{ marginBottom: 8 }}>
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
          </div>

          {loadingDetail ? (
            <div className="muted" style={{ padding: '18px 0' }}>
              Loading challenge & saved draft…
            </div>
          ) : curSummary ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={curSummary.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <h2 id="qTitle" style={{ marginBottom: 4 }}>
                    {selectedDetail?.title || curSummary.title}
                  </h2>
                  <span className="muted" style={{ fontFamily: 'var(--mono)', fontSize: '0.8rem' }}>
                    {curSummary.difficulty ? `${curSummary.difficulty} · ` : ''}
                    {curSummary.points ?? 0} pts
                  </span>
                </div>
                <p className="prompt" id="qPrompt">
                  {selectedDetail?.story || selectedDetail?.expectedBehavior || 'Fix the bug in this code and submit.'}
                </p>
                {selectedDetail?.story && selectedDetail?.expectedBehavior ? (
                  <p className="prompt" style={{ marginTop: 0, color: 'var(--accent-2)' }}>
                    <strong>Expected:</strong> {selectedDetail.expectedBehavior}
                  </p>
                ) : null}
              </motion.div>
            </AnimatePresence>
          ) : (
            <p className="muted">Waiting for round challenges…</p>
          )}

          <div className="editor-wrap">
            <div className="gutter" ref={gutterRef} id="gutter" aria-hidden="true">
              {linesText}
            </div>
            <textarea
              ref={codeRef}
              id="code"
              className="code-editor"
              spellCheck={false}
              aria-label="Code editor"
              value={codeValue}
              disabled={!curSummary || loadingDetail}
              onScroll={handleScroll}
              onChange={(e) => onChangeCode(e.target.value)}
            />
          </div>

          <div className="actions">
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
                disabled={!curSummary || loadingDetail || isPaused || isJudging || cooldownSeconds > 0}
                onClick={onSubmit}
              >
                {cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s`
                  : isJudging
                  ? formatVerdictStatus(activeVerdict?.status || 'queued')
                  : isSolved
                  ? 'Solved ✓'
                  : 'Submit fix'}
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

            {sampleTests.map((st, idx) => (
              <div className="test" key={idx}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: '0.82rem' }}>
                  Sample {idx + 1} · Input: <code>{st.input}</code> → Output: <code>{st.expectedOutput}</code>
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

          <div className="bank">
            <button
              className="bank-toggle"
              id="bankToggle"
              type="button"
              aria-expanded={bankOpen}
              onClick={() => setBankOpen((v) => !v)}
            >
              Question bank · {totalSolved} of {totalChallenges} solved {bankOpen ? '▴' : '▾'}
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
                  {rooms.map((rm, ri) => {
                    const isCur = ri === currentRoomIndex;
                    const doneCount = rm.challenges.filter(
                      (c) => c.status === 'solved' || c.status === 'accepted'
                    ).length;

                    return (
                      <div className="bank-level" key={rm.name}>
                        <div className="bank-title">
                          <span>
                            Room {ri + 1} · {rm.name}
                          </span>
                          <span>
                            {doneCount} of {rm.challenges.length} solved ·{' '}
                            {rm.cleared ? 'cleared' : isCur ? 'current' : 'open'}
                          </span>
                        </div>
                        <div className="bank-grid">
                          {rm.challenges.map((ch, j) => {
                            const itemSolved = ch.status === 'solved' || ch.status === 'accepted';
                            return (
                              <button
                                key={ch.id}
                                className={`qbtn ${isCur && j === qIdx ? 'on' : ''} ${itemSolved ? 'solved' : ''}`}
                                type="button"
                                title={ch.title}
                                aria-label={ch.title}
                                onClick={() => {
                                  if (ri !== currentRoomIndex) {
                                    onSelectRoom(ri, j);
                                  } else {
                                    onSelectQuestion(j);
                                  }
                                }}
                              >
                                {itemSolved ? '✓ ' : ''}
                                {ch.position ?? j + 1}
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
        </div>

        <ShipMap
          rooms={rooms}
          currentRoomIndex={currentRoomIndex}
          onSelectRoom={(ri) => onSelectRoom(ri, 0)}
        />
      </div>
    </motion.section>
  );
}
