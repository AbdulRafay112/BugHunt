'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const tabs = [
  ['s-waiting', 'Waiting room'],
  ['s-arena', 'Arena'],
  ['s-board', 'Leaderboard'],
];

function fmtAnnouncementTime(value) {
  if (!value) return '';
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function TopBar({
  activeScreen,
  onSelectTab,
  teamName,
  lockedLangName,
  onSignOut,
  signingOut,
  controlsLocked = false,
  showArena,
  showWaiting,
  announcement,
  hasUnreadAnnouncement,
  onMarkAnnouncementRead,
}) {
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef(null);

  useEffect(() => {
    if (!bellOpen) return;
    function handleOutside(event) {
      if (bellRef.current && !bellRef.current.contains(event.target)) {
        setBellOpen(false);
      }
    }
    function handleEscape(event) {
      if (event.key === 'Escape') setBellOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [bellOpen]);

  if (!teamName && activeScreen === 's-login') {
    return <header className="zero-login-header"><span>Progenesis 2027</span><span>Bug Hunt module</span></header>;
  }

  return (
    <header className="signal-header">
      <div className="signal-brand"><span aria-hidden="true">✳</span> Bug Hunt</div>
      {teamName && (
        <nav className="signal-nav" aria-label="Competition screens">
          {tabs.filter(([id]) => (id !== 's-arena' || showArena) && (id !== 's-waiting' || showWaiting)).map(([id, label]) => (
            <button
              key={id}
              id={`t-${id.slice(2)}`}
              type="button"
              disabled={controlsLocked}
              aria-current={activeScreen === id ? 'page' : undefined}
              onClick={() => onSelectTab(id)}
            >
              {activeScreen === id && <motion.span className="signal-nav-marker" layoutId="active-competition-screen"
                transition={{ type: 'spring', stiffness: 420, damping: 36 }} aria-hidden="true" />}
              <span className="signal-nav-label">{label}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="signal-header-actions">
        {teamName && (
          <div className="signal-bell-wrap" ref={bellRef}>
            <button
              type="button"
              id="announcementBellBtn"
              disabled={controlsLocked}
              className={`signal-bell-btn ${hasUnreadAnnouncement ? 'unread' : ''}`}
              aria-label={
                hasUnreadAnnouncement
                  ? 'Organizer announcements (unread)'
                  : 'Organizer announcements'
              }
              aria-expanded={bellOpen}
              onClick={() => setBellOpen((v) => !v)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {hasUnreadAnnouncement && <span className="signal-bell-dot" aria-hidden="true" />}
            </button>

            <AnimatePresence>
              {bellOpen && (
                <motion.div
                  className="signal-bell-popover"
                  role="dialog"
                  aria-label="Organizer announcement"
                  initial={{ opacity: 0, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.97 }}
                  transition={{ duration: 0.16 }}
                >
                  <div className="signal-bell-head">
                    <span>Mission Broadcast</span>
                    {announcement ? (
                      <span className={`signal-bell-status ${hasUnreadAnnouncement ? 'new' : 'read'}`}>
                        {hasUnreadAnnouncement ? 'Unread' : 'Read'}
                      </span>
                    ) : null}
                  </div>

                  {announcement ? (
                    <>
                      <p className="signal-bell-msg">{announcement.message}</p>
                      <div className="signal-bell-foot">
                        <span className="signal-bell-time">
                          {fmtAnnouncementTime(announcement.createdAt) || 'Latest'}
                        </span>
                        {hasUnreadAnnouncement ? (
                          <button
                            type="button"
                            className="signal-bell-read-btn"
                            disabled={controlsLocked}
                            onClick={() => {
                              onMarkAnnouncementRead?.();
                            }}
                          >
                            Mark as read
                          </button>
                        ) : (
                          <span className="signal-bell-read-tag">✓ Read</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="signal-bell-empty">No announcements from organizers yet.</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {teamName && (
          <span className="signal-crew">
            {teamName}
            {lockedLangName && ` · ${lockedLangName}`}
          </span>
        )}
        {teamName && (
          <button
            className="signal-sign-out"
            type="button"
            onClick={onSignOut}
            disabled={signingOut || controlsLocked}
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        )}
      </div>
    </header>
  );
}
