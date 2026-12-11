export function teamView({ id, name, language, tabSwitches = 0 }) {
  return { id, name, language, ...(tabSwitches > 0 && { tabSwitches }) };
}

export function challengeSummaryView(challenge, { solved, language, locked }) {
  const { id, position, room, title, difficulty, points } = challenge;
  return {
    id, position, room, title, difficulty, points,
    status: solved ? 'solved' : locked ? 'locked' : 'open',
    languages: [language],
  };
}

export function challengeDetailView(challenge, progress) {
  const { story, expectedBehavior, sampleTests, starter, statement } = challenge;
  const { language } = progress;
  const buggyCode = starter[language];
  const demoAnswer = demoAnswerFor(challenge, buggyCode);
  return {
    ...challengeSummaryView(challenge, progress),
    story, expectedBehavior, sampleTests,
    ...(typeof statement === 'string' && { statement }),
    languages: [{ language, buggyCode }],
    ...(demoAnswer && { demoAnswer }),
  };
}

function demoAnswerFor(challenge, code) {
  if (process.env.BUGHUNT_DEMO_ANSWERS !== '1' || !challenge.title?.startsWith('QA sample: ') || typeof code !== 'string' ||
      !['Sample sector used to rehearse the hull map.', 'Sample sector used to rehearse the ship repair sequence.'].includes(challenge.story)) return;
  const expression = /\breading - (\d+)\b/g;
  const answer = code.replace(expression, 'reading + $1');
  if (answer !== code) return answer;
}

export function receiptView({ id, status }) {
  return { submissionId: id, status };
}

export function submissionView(attempt) {
  const { id, challengeId, status, passedTests, totalTests, message, pointsAwarded, submittedAt } = attempt;
  return { id, challengeId, status, passedTests, totalTests, message, pointsAwarded, submittedAt };
}
