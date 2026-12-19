import { createHash } from 'node:crypto';

export const roundMinutes = { 1: 60, 2: 75 };
const repairCount = 10;

export function teamFinishedRepairs(challenges, solved) {
  const repairs = challenges.filter(challenge => challenge.roundId === 2);
  return repairs.length === repairCount && repairs.every(challenge => solved.has(challenge.id));
}

export function roundOneOrder(challenges, teamId) {
  return challenges.map(challenge => ({
    challenge,
    order: createHash('sha256').update(`${teamId}:${challenge.id}`).digest('hex'),
  })).sort((a, b) => a.order.localeCompare(b.order))
    .map(({ challenge }, index) => ({ ...challenge, position: index + 1 }));
}

export function firstOpenRepair(challenges, solved) {
  return challenges.find(challenge => challenge.roundId === 2 && !solved.has(challenge.id));
}

export function repairLocked(challenges, solved, challenge) {
  return challenge.roundId === 2 && !solved.has(challenge.id) &&
    firstOpenRepair(challenges, solved)?.id !== challenge.id;
}

export function validateRuleBookBank(challenges) {
  const roundOne = challenges.filter(challenge => (challenge.roundNo ?? 1) === 1);
  const roundTwo = challenges.filter(challenge => challenge.roundNo === 2);
  const distribution = [['easy', 10, 1], ['medium', 5, 3], ['hard', 5, 5]];
  const correctRoundOne = roundOne.length === 20 && distribution.every(([difficulty, count, points]) =>
    roundOne.filter(challenge => challenge.difficulty === difficulty && challenge.points === points).length === count);
  if (!correctRoundOne || roundTwo.length !== repairCount || roundTwo.some(challenge => challenge.points !== 5)) {
    throw new Error('Rule-book roster needs 10 easy × 1, 5 medium × 3, 5 hard × 5 in Round 1 and 10 × 5 in Round 2.');
  }
}
