'use client';

import { motion } from 'framer-motion';

export default function SignalTransmission({
  channel, title, accent, copy, readout, signalKey = 0,
}) {
  return (
    <div className="signal-transmission">
      <div className="signal-art" aria-hidden="true">
        <div className="signal-art-backdrop" />
        <span key={signalKey} className="signal-comet" />
      </div>
      <motion.div
        key={`${signalKey}-${channel}`}
        className="signal-story"
        initial={{ opacity: 0, y: 9 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38 }}
      >
        <p className="signal-eyebrow">{channel}</p>
        <h1>{title}<br /><em>{accent}</em></h1>
        <p className="signal-story-copy">{copy}</p>
      </motion.div>
      {readout && <div className="signal-readout" aria-hidden="true">
        <span key={signalKey} className="signal-bars"><i /><i /><i /><i /><i /></span>
        {readout}
      </div>}
    </div>
  );
}
