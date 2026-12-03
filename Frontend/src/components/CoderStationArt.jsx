'use client';

export default function CoderStationArt() {
  return (
    <div className="waiting-coder-art" aria-hidden="true">
      <svg viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id="planetGlow" cx="50%" cy="48%" r="45%">
            <stop offset="0%" stopColor="rgba(192, 132, 252, 0.42)" />
            <stop offset="55%" stopColor="rgba(109, 40, 217, 0.16)" />
            <stop offset="100%" stopColor="rgba(11, 7, 22, 0)" />
          </radialGradient>
          <linearGradient id="screenGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2e1858" />
            <stop offset="100%" stopColor="#120926" />
          </linearGradient>
          <linearGradient id="deskFade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(17, 10, 34, 0.3)" />
            <stop offset="100%" stopColor="rgba(11, 7, 22, 0.98)" />
          </linearGradient>
        </defs>

        {/* Space window & purple planet */}
        <circle cx="600" cy="140" r="190" fill="url(#planetGlow)" />
        <circle cx="600" cy="155" r="95" fill="rgba(76, 29, 149, 0.35)" stroke="rgba(216, 180, 254, 0.28)" strokeWidth="1.5" />
        <ellipse cx="600" cy="160" rx="160" ry="22" fill="none" stroke="rgba(179, 136, 255, 0.25)" strokeWidth="1.5" transform="rotate(-8 600 160)" />

        {/* Desk horizon */}
        <rect x="0" y="255" width="1200" height="65" fill="url(#deskFade)" />
        <line x1="120" y1="255" x2="1080" y2="255" stroke="rgba(179, 136, 255, 0.26)" strokeWidth="1.5" />

        {/* Left curved monitor */}
        <g transform="translate(305, 135) skewY(6)">
          <rect x="0" y="0" width="155" height="96" rx="8" fill="url(#screenGlow)" stroke="rgba(179, 136, 255, 0.55)" strokeWidth="2" />
          <rect x="14" y="16" width="68" height="5" rx="2.5" fill="#5fd4ff" opacity="0.65" />
          <rect x="14" y="28" width="96" height="4" rx="2" fill="#b388ff" opacity="0.55" />
          <rect x="24" y="38" width="76" height="4" rx="2" fill="#e2c8ff" opacity="0.45" />
          <rect x="24" y="48" width="88" height="4" rx="2" fill="#7cf0b5" opacity="0.5" />
          <rect x="14" y="60" width="54" height="4" rx="2" fill="#b388ff" opacity="0.45" />
          <rect x="14" y="72" width="110" height="4" rx="2" fill="#5fd4ff" opacity="0.35" />
        </g>

        {/* Center monitor */}
        <g transform="translate(495, 124)">
          <rect x="0" y="0" width="210" height="110" rx="9" fill="url(#screenGlow)" stroke="rgba(216, 180, 254, 0.65)" strokeWidth="2" />
          <rect x="18" y="18" width="90" height="5" rx="2.5" fill="#b388ff" opacity="0.7" />
          <rect x="18" y="30" width="142" height="4" rx="2" fill="#5fd4ff" opacity="0.5" />
          <rect x="30" y="42" width="118" height="4" rx="2" fill="#e2c8ff" opacity="0.45" />
          <rect x="30" y="54" width="132" height="4" rx="2" fill="#7cf0b5" opacity="0.5" />
          <rect x="18" y="68" width="84" height="4" rx="2" fill="#ffd166" opacity="0.45" />
          <rect x="18" y="80" width="150" height="4" rx="2" fill="#b388ff" opacity="0.35" />
        </g>

        {/* Right curved monitor */}
        <g transform="translate(740, 150) skewY(-6)">
          <rect x="0" y="0" width="155" height="96" rx="8" fill="url(#screenGlow)" stroke="rgba(95, 212, 255, 0.5)" strokeWidth="2" />
          <rect x="14" y="16" width="84" height="5" rx="2.5" fill="#7cf0b5" opacity="0.6" />
          <rect x="14" y="28" width="108" height="4" rx="2" fill="#5fd4ff" opacity="0.5" />
          <rect x="24" y="38" width="90" height="4" rx="2" fill="#b388ff" opacity="0.45" />
          <rect x="24" y="48" width="70" height="4" rx="2" fill="#e2c8ff" opacity="0.45" />
          <rect x="14" y="60" width="98" height="4" rx="2" fill="#ff7aa8" opacity="0.45" />
        </g>

        {/* Coder astronaut silhouette from behind */}
        <g transform="translate(600, 222)">
          {/* Shoulders / suit */}
          <path d="M-86,98 C-84,42 -52,20 0,20 C52,20 84,42 86,98 Z" fill="#170f2b" stroke="rgba(179, 136, 255, 0.5)" strokeWidth="2" />
          {/* Backpack */}
          <rect x="-44" y="30" width="88" height="62" rx="18" fill="#1e1435" stroke="rgba(179, 136, 255, 0.35)" strokeWidth="1.5" />
          {/* Helmet + headphones */}
          <circle cx="0" cy="-16" r="38" fill="#1b1232" stroke="rgba(226, 200, 255, 0.55)" strokeWidth="2" />
          <path d="M-40,-18 C-42,-58 42,-58 40,-18" fill="none" stroke="#b388ff" strokeWidth="5" strokeLinecap="round" />
          <rect x="-46" y="-26" width="12" height="24" rx="6" fill="#2a1b46" stroke="#b388ff" strokeWidth="1.5" />
          <rect x="34" y="-26" width="12" height="24" rx="6" fill="#2a1b46" stroke="#b388ff" strokeWidth="1.5" />
        </g>
      </svg>
    </div>
  );
}
