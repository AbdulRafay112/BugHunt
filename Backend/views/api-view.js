export function teamView({ id, name, language, tabSwitches = 0 }) {
  return { id, name, language, ...(tabSwitches > 0 && { tabSwitches }) };
}

export function challengeSummaryView(challenge, { solved, language }) {
  const { id, position, room, title, difficulty, points } = challenge;
  return {
    id, position, room, title, difficulty, points,
    status: solved ? 'solved' : 'open',
    languages: [language],
  };
}

export function challengeDetailView(challenge, progress) {
  const { story, expectedBehavior, sampleTests, starter } = challenge;
  const { language } = progress;
  return {
    ...challengeSummaryView(challenge, progress),
    story, expectedBehavior, sampleTests,
    languages: [{ language, buggyCode: starter[language] }],
  };
}

export function receiptView({ id, status }) {
  return { submissionId: id, status };
}

export function submissionView(attempt) {
  const { id, challengeId, status, passedTests, totalTests, message, pointsAwarded, submittedAt } = attempt;
  return { id, challengeId, status, passedTests, totalTests, message, pointsAwarded, submittedAt };
}
