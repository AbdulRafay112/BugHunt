import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuestionBank, buildRoomsFromChallenges } from '../src/lib/gameData.js';

test('Round 1 numbers the supplied sequence across rooms and difficulties', () => {
  const assigned = [
    { id: 19, room: 'Bridge', position: 8, difficulty: 'hard' },
    { id: 3, room: 'Engine', position: 1, difficulty: 'easy' },
    { id: 42, room: 'Bridge', position: 5, difficulty: 'medium' },
    { id: 8, room: 'Engine', position: 2, difficulty: 'easy' },
  ];
  for (const solved of [null, 3]) {
    const rooms = buildRoomsFromChallenges(assigned.map(question => ({
      ...question, status: question.id === solved ? 'solved' : 'open',
    })), 1);
    const bank = buildQuestionBank(rooms, 1);
    assert.deepEqual(bank.map(slot => slot.number), [1, 2, 3, 4]);
    assert.deepEqual(bank.map(slot => slot.challenge.id), [19, 3, 42, 8]);
    for (const { challenge, roomIndex, questionIndex } of bank) {
      assert.equal(rooms[roomIndex].challenges[questionIndex].id, challenge.id);
    }
  }
});

test('Round 2 still follows the numbered repair sequence', () => {
  const rooms = buildRoomsFromChallenges([
    { id: 9, position: 2, status: 'locked' },
    { id: 15, position: 1, status: 'open' },
  ], 2);
  const bank = buildQuestionBank(rooms, 2);
  assert.deepEqual(bank.map(slot => [slot.number, slot.challenge.id]), [[1, 15], [2, 9]]);
});
