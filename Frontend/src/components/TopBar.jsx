'use client';

const tabs = [
  ['s-waiting', 'Waiting room'],
  ['s-arena', 'Arena'],
  ['s-board', 'Leaderboard'],
];

export default function TopBar({
  activeScreen, onSelectTab, teamName, lockedLangName, onSignOut, signingOut,
  showArena, palette, palettes, onPalette,
}) {
  return (
    <header className="signal-header">
      <div className="signal-brand"><span aria-hidden="true">✳</span> Bug Hunt</div>
      {teamName && (
        <nav className="signal-nav" aria-label="Competition screens">
          {tabs.filter(([id]) => id !== 's-arena' || showArena).map(([id, label]) => (
            <button key={id} id={`t-${id.slice(2)}`} type="button"
              aria-current={activeScreen === id ? 'page' : undefined} onClick={() => onSelectTab(id)}>
              {label}
            </button>
          ))}
        </nav>
      )}
      <div className="signal-header-actions">
        {teamName && <span className="signal-crew">{teamName}{lockedLangName && ` · ${lockedLangName}`}</span>}
        <label className="signal-palette">Palette
          <select value={palette} onChange={event => onPalette(event.target.value)}>
            {palettes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {teamName && <button className="signal-sign-out" type="button" onClick={onSignOut} disabled={signingOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>}
      </div>
    </header>
  );
}
