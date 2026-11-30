import { readFile } from 'node:fs/promises';
import { readCppQuestionBank } from './cpp-question-bank.js';
import { createPool, transaction } from './postgres.js';

const [directory, metadataFile] = process.argv.slice(2);
const { DATABASE_URL } = process.env;
if (!directory || !DATABASE_URL) {
  throw new Error('Set DATABASE_URL and run node import-cpp-bank.js <archive folder> [metadata.json].');
}
const questions = await readCppQuestionBank(directory);
const questionIds = new Set(questions.map(question => question.id));
const metadata = metadataFile ? JSON.parse(await readFile(metadataFile, 'utf8')) : {};
if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
  throw new Error('Question metadata must be an object keyed by question ID.');
}
for (const [id, entry] of Object.entries(metadata)) {
  if (!questionIds.has(id) || !entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error('Invalid metadata for ' + id);
  }
}
const migration = await readFile(new URL('./db/question-bank.sql', import.meta.url), 'utf8');
const pool = createPool(DATABASE_URL);
try {
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(19701252)');
    await client.query(migration);
    for (const { id, buggy, fixed, tests } of questions) {
      await client.query(`
        INSERT INTO bughunt_cpp_question_bank (question_id, buggy_code, fixed_code, tests, metadata)
        VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (question_id) DO UPDATE SET
          buggy_code = excluded.buggy_code,
          fixed_code = excluded.fixed_code,
          tests = excluded.tests,
          metadata = bughunt_cpp_question_bank.metadata || excluded.metadata`,
        [id, buggy, fixed, JSON.stringify(tests), metadata[id] ?? {}]);
    }
  });
  console.log('Imported ' + questions.length + ' C++ questions into PostgreSQL.');
} finally {
  await pool.end();
}
