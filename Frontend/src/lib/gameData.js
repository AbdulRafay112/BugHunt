export const ROUND_SECONDS = 60 * 60;
export const ROUND_MINUTES = { 1: 60, 2: 75 };

export const LANGUAGES = [
  {
    id: 'python',
    name: 'Python',
    badge: 'PY',
    tag: 'Python 3',
    accent: '#5fd4ff',
    description: 'Clean indentation and dynamic typing for fast triage.',
    snippet: 'a, b = map(int, input().split())\nprint(a + b)',
  },
  {
    id: 'cpp',
    name: 'C++',
    badge: 'C++',
    tag: 'C++17 · STL',
    accent: '#b388ff',
    description: 'High-speed compiled execution with vectors and streams.',
    snippet: 'int a, b;\ncin >> a >> b;\ncout << a + b << endl;',
  },
  {
    id: 'java',
    name: 'Java',
    badge: 'JAVA',
    tag: 'Java 17 · JVM',
    accent: '#ffd166',
    description: 'Strict static types and structured class-based solutions.',
    snippet: 'int a = sc.nextInt();\nint b = sc.nextInt();\nSystem.out.println(a + b);',
  },
];

export const LANGUAGE_MAP = Object.fromEntries(LANGUAGES.map((l) => [l.id, l]));

export const SHIP_STATIONS = [
  { x: 50, y: 150, color: '#5fd4ff' },
  { x: 110, y: 150, color: '#b388ff' },
  { x: 165, y: 95, color: '#ffd166' },
  { x: 225, y: 95, color: '#ff7aa8' },
  { x: 275, y: 150, color: '#7cf0b5' },
];

export function isQuestionSolved(challenge) {
  return challenge?.status === 'solved' || challenge?.status === 'accepted';
}

export function buildRoomsFromChallenges(challenges = [], roundNo = 1) {
  // Round 1 arrives in the team's assigned order. Capture it before grouping by room.
  const sorted = roundNo === 2
    ? [...challenges].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    : challenges.map((challenge, bankIndex) => ({ ...challenge, bankIndex }));
  const map = new Map();

  for (const ch of sorted) {
    const roomName = ch.room || 'Sector';
    const key = roundNo === 2 ? ch.id : roomName;
    if (!map.has(key)) {
      const idx = map.size;
      const station = SHIP_STATIONS[idx % SHIP_STATIONS.length];
      map.set(key, {
        name: roundNo === 2 ? ch.title : roomName,
        systemName: roomName,
        x: station.x,
        y: station.y,
        color: station.color,
        challenges: [],
      });
    }
    map.get(key).challenges.push(ch);
  }

  return Array.from(map.values()).map((room, idx) => {
    const allSolved =
      room.challenges.length > 0 &&
      room.challenges.every(isQuestionSolved);
    return {
      ...room,
      index: idx,
      cleared: allSolved,
      locked: room.challenges.every(challenge => challenge.status === 'locked'),
    };
  });
}

export function buildQuestionBank(rooms, roundNo = 1) {
  const slots = rooms.flatMap((room, roomIndex) =>
    room.challenges.map((challenge, questionIndex) => ({ challenge, roomIndex, questionIndex }))
  );
  if (roundNo === 1) slots.sort((a, b) => a.challenge.bankIndex - b.challenge.bankIndex);
  return slots.map((question, index) => ({ ...question, number: index + 1 }));
}

export const fmtTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

export const fmtRepairTime = (seconds) => {
  if (seconds === null || seconds === undefined) return '—';
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
};
