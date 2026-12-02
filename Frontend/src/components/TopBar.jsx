'use client';

import { motion } from 'framer-motion';

const TABS = [
  { id: 's-login', label: 'Login and rules' },
  { id: 's-waiting', label: 'Waiting room' },
  { id: 's-arena', label: 'Arena' },
  { id: 's-board', label: 'Leaderboard' },
];

export default function TopBar({ activeScreen, onSelectTab, teamName, lockedLangName }) {
  const visibleTabs = teamName ? TABS.filter((tab) => tab.id !== 's-login') : TABS;

  return (
    <header className="topbar">
      <div className="brand">
        <span>
          PRO<span>GENESIS</span>&apos;27 · Bug Hunt
        </span>
        {teamName ? (
          <span className="team-pill" title="Signed-in squad">
            {teamName}
            {lockedLangName ? ` · 🔒 ${lockedLangName}` : ''}
          </span>
        ) : null}
      </div>
      <nav className="tabs" role="tablist" aria-label="Screens">
        {visibleTabs.map((tab) => {
          const selected = activeScreen === tab.id;
          return (
            <button
              key={tab.id}
              className="tab"
              role="tab"
              aria-selected={selected}
              aria-controls={tab.id}
              id={`t-${tab.id.slice(2)}`}
              type="button"
              onClick={() => onSelectTab(tab.id)}
            >
              {selected && (
                <motion.span
                  layoutId="activeTabPill"
                  className="tab-pill-bg"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />
              )}
              {tab.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
