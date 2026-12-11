import CapsuleViewport from './CapsuleViewport';

export default function HullDamageBoard({ rooms, currentRoomIndex, questionIndex, onSelectRoom, verdict }) {
  const breaches = rooms.flatMap((room, roomIndex) => room.challenges.map((challenge, index) => ({
    challenge, roomIndex, index,
  }))).sort((a, b) => a.challenge.position - b.challenge.position);
  const recovered = breaches.filter(({ challenge }) => challenge.status === 'solved').length;
  const selectedBreach = breaches.find(({ roomIndex, index }) =>
    roomIndex === currentRoomIndex && index === questionIndex)?.challenge;
  const progress = breaches.length ? recovered / breaches.length : 0;
  const locateAt = Math.ceil(breaches.length / 2);
  const milestones = [
    { label: 'Beacon found', reached: recovered >= 1 },
    { label: 'Ship located', reached: recovered >= locateAt && recovered > 0 },
    { label: 'Repair link ready', reached: progress === 1 },
  ];
  const next = milestones.findIndex(milestone => !milestone.reached);
  const transmission = next === 0 ? 'Mission Control to capsule. The courier went dark just after you evacuated. Fix a signal fragment to find its emergency beacon.'
    : next === 1 ? 'There it is. The distress beacon is responding on emergency power. Recover more signals so we can get a position.'
    : next === 2 ? 'We have the courier’s coordinates. Plotting an approach. Recover the remaining diagnostics so you know what needs repair.'
    : 'Diagnostics received. We’ll bring you alongside the courier when the round ends. Stand by for docking.';

  return (
    <aside className="card hull-damage" aria-label="Rescue signal map">
      <div className="hull-map-header">
        <div><span>Emergency capsule uplink</span><h2>Rescue signal map</h2></div>
        <p aria-live="polite"><strong>{recovered} / {breaches.length}</strong><span>signals recovered</span></p>
      </div>
      <CapsuleViewport phase={recovered >= locateAt && recovered > 0 ? 'located' : recovered > 0 ? 'beacon' : 'drift'} />
      <div className="hull-route">
        <div className="hull-meter" aria-hidden="true"><span style={{ width: `${progress * 100}%` }} /></div>
        <ol aria-label="Rescue milestones">
          {milestones.map(({ label, reached }, index) => <li key={label} data-reached={reached || undefined}
            aria-current={index === next ? 'step' : undefined}>
            <span aria-hidden="true">{reached ? '✓' : '◇'}</span> {label}
          </li>)}
        </ol>
        <p role="status" key={transmission}>{transmission}</p>
      </div>
      <div className="hull-schematic">
      <div className="hull-breach-grid">
        {breaches.map(({ challenge, roomIndex, index }) => {
          const solved = challenge.status === 'solved';
          const selected = roomIndex === currentRoomIndex && index === questionIndex;
          const status = verdict?.challengeId === challenge.id ? verdict.status : null;
          const checking = status === 'queued' || status === 'running';
          const failed = status && !checking && !['accepted', 'internal_error'].includes(status);
          const state = solved ? 'recovered' : checking ? 'checking' : failed ? 'failed' : 'open';
          const label = { recovered: 'Recovered', checking: 'Checking', failed: 'Retry', open: 'Offline' }[state];
          return <button key={challenge.id} type="button" data-state={state}
            data-fresh-signal={solved && status === 'accepted' || undefined}
            aria-current={selected ? 'true' : undefined}
            aria-label={`Signal ${challenge.position}, ${challenge.title}, ${challenge.difficulty}, ${challenge.points} marks, ${label}`}
            onClick={() => onSelectRoom(roomIndex, index)}>
            <span className="hull-fault" aria-hidden="true" />
            <strong>{String(challenge.position).padStart(2, '0')}</strong>
            <small>{label}</small>
          </button>;
        })}
      </div>
      </div>
      {selectedBreach && <p className="hull-selection">
        <strong>Signal {String(selectedBreach.position).padStart(2, '0')} · {selectedBreach.title}</strong>
        <span>{selectedBreach.difficulty} · {selectedBreach.points} {selectedBreach.points === 1 ? 'mark' : 'marks'}</span>
      </p>}
    </aside>
  );
}
