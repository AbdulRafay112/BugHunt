import { readFile } from 'node:fs/promises';
import { createPool, transaction } from './postgres.js';
import { hashCode } from './models/credentials.js';

const { DATABASE_URL, CONTEST_FILE } = process.env;
if (!DATABASE_URL || !CONTEST_FILE) throw new Error('Set DATABASE_URL and CONTEST_FILE.');
const data = JSON.parse(await readFile(CONTEST_FILE, 'utf8'));
const starts = new Date(data.startsAt);
const ends = new Date(data.endsAt);
const text = value => typeof value === 'string' && value.length > 0;
if (!text(data.startsAt) || !text(data.endsAt) || !(starts < ends) ||
    !Array.isArray(data.teams) || !data.teams.length ||
    !Array.isArray(data.challenges) || data.challenges.length !== 5) {
  throw new Error('Provide a valid round window, a nonempty roster, and five challenges.');
}
const teams = [];
for (const team of data.teams) {
  if (!text(team.name?.trim()) || team.name.length > 100 ||
      typeof team.accessCode !== 'string' || team.accessCode.length < 16 || team.accessCode.length > 256) {
    throw new Error('Each team needs a name and an access code of 16–256 characters.');
  }
  teams.push({ name: team.name.trim(), codeHash: await hashCode(team.accessCode) });
}
if (new Set(data.teams.map(team => team.accessCode)).size !== teams.length) {
  throw new Error('Use a different access code for every team.');
}
for (const challenge of data.challenges) {
  if (!Number.isInteger(challenge.id) || challenge.id < 1 || !Number.isInteger(challenge.points) ||
      challenge.points < 1 || !['easy', 'medium', 'hard'].includes(challenge.difficulty) ||
      !['room', 'title', 'story', 'expectedBehavior'].every(key => text(challenge[key])) ||
      !['python', 'cpp', 'java'].every(language => text(challenge.starter?.[language])) ||
      !Array.isArray(challenge.tests) || challenge.tests.length < 2 || challenge.tests.length > 8 ||
      !challenge.tests.every(test =>
        typeof test.input === 'string' && typeof test.expectedOutput === 'string')) {
    throw new Error('Every challenge needs three language starters, metadata, and 2–8 tests.');
  }
}

const pool = createPool(DATABASE_URL);
try {
  const schema = await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8');
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(19701251)');
    await client.query(schema);
    const { rowCount } = await client.query('SELECT id FROM bughunt_round WHERE id = 1');
    if (rowCount) throw new Error('This database already has a competition.');
    await client.query('INSERT INTO bughunt_round VALUES (1,$1,$2)', [starts, ends]);
    for (const team of teams) {
      await client.query('INSERT INTO bughunt_team (name, code_hash) VALUES ($1,$2)', [team.name, team.codeHash]);
    }
    for (const [index, challenge] of data.challenges.entries()) {
      const { id, tests, room, title, difficulty, points, story, expectedBehavior, starter } = challenge;
      const sampleTests = [tests[0]];
      await client.query('INSERT INTO bughunt_challenge VALUES ($1,$2,$3)', [
        id, index + 1, { tests, room, title, difficulty, points, story, expectedBehavior, starter, sampleTests },
      ]);
    }
  });
  console.log('Competition database initialized.');
} finally {
  await pool.end();
}
