import { motion } from 'framer-motion';

const notices = {
  broadcast: { label: 'Mission control', title: 'Organizer broadcast', symbol: '⌁' },
  warning: { label: 'Competition integrity', title: 'Tab switch warning · 1 of 2', symbol: '!' },
  disqualified: { label: 'Competition access revoked', title: 'Team disqualified', symbol: '×' },
};

export default function SignalNotice({ kind, children, onDismiss }) {
  const { label, title, symbol } = notices[kind];
  const toast = kind === 'broadcast';
  return (
    <motion.section
      className={`signal-notice signal-notice--${kind}`}
      initial={{ opacity: 0, x: toast ? 32 : 0, y: toast ? -6 : 12, scale: 0.98 }}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: toast ? 20 : 0, scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
    >
      <span className="signal-notice-icon" aria-hidden="true">{symbol}</span>
      <div className="signal-notice-content" role={toast ? 'status' : 'alert'}>
        <span className="signal-notice-label">{label}</span>
        <h2>{title}</h2>
        <p>{children}</p>
        {onDismiss && (
          <button type="button" className="signal-notice-dismiss" onClick={onDismiss}>Mark as read</button>
        )}
      </div>
    </motion.section>
  );
}
