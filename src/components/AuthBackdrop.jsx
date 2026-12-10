import { useEffect, useRef } from 'react';

const CITY_NODES = [
  // North America
  { x: 215, y: 235, r: 2.6, delay: '0s' },
  { x: 265, y: 245, r: 3.1, delay: '1.1s' },
  { x: 315, y: 240, r: 3.3, delay: '0.4s' },
  { x: 245, y: 292, r: 2.4, delay: '2.0s' },
  // South America
  { x: 405, y: 465, r: 3.0, delay: '0.8s' },
  { x: 365, y: 525, r: 2.4, delay: '2.3s' },
  // Europe
  { x: 645, y: 205, r: 3.2, delay: '0.3s' },
  { x: 682, y: 218, r: 3.0, delay: '1.6s' },
  { x: 725, y: 202, r: 2.5, delay: '2.8s' },
  // Africa & Middle East
  { x: 705, y: 315, r: 2.5, delay: '1.3s' },
  { x: 735, y: 515, r: 2.6, delay: '0.6s' },
  { x: 830, y: 300, r: 3.1, delay: '1.9s' },
  // Asia & APAC
  { x: 925, y: 318, r: 3.4, delay: '0.9s' },
  { x: 1035, y: 392, r: 3.1, delay: '2.1s' },
  { x: 1125, y: 282, r: 3.0, delay: '0.5s' },
  { x: 1190, y: 262, r: 3.3, delay: '1.4s' },
  // Australia
  { x: 1185, y: 520, r: 2.9, delay: '2.5s' }
];

const TELECOM_ARCS = [
  'M 315 240 Q 480 120 645 205',
  'M 215 235 Q 265 205 315 240',
  'M 315 240 Q 340 350 405 465',
  'M 645 205 Q 690 250 830 300',
  'M 682 218 Q 715 360 735 515',
  'M 830 300 Q 885 275 925 318',
  'M 925 318 Q 985 335 1035 392',
  'M 925 318 Q 1055 210 1190 262',
  'M 1035 392 Q 1125 425 1185 520',
  'M 1125 282 Q 1160 260 1190 262'
];

export function MailIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="11" width="15" height="9.5" rx="2.5" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </svg>
  );
}

export function EyeIcon({ open }) {
  return open ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6.5 0-10-8-10-8a19.7 19.7 0 0 1 5.06-6.94" />
      <path d="M9.9 4.24A10.6 10.6 0 0 1 12 4c6.5 0 10 8 10 8a19.6 19.6 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function AuthLogoHeader({ title, subtitle }) {
  return (
    <div className="auth-brand">
      <div className="auth-brand-top">
        <img
          src="/assets/mobileum-logo-transparent.png"
          alt="Mobileum"
          className="auth-brand-logo"
          onError={(e) => {
            if (!e.currentTarget.dataset.fallback) {
              e.currentTarget.dataset.fallback = '1';
              e.currentTarget.src = '/assets/mobileum-logo.gif';
            }
          }}
        />
        <span className="auth-brand-name">Mobileum</span>
      </div>
      <div className="auth-brand-divider" aria-hidden="true" />
      <h1 className="auth-title">{title}</h1>
      {subtitle && <p className="auth-subtitle">{subtitle}</p>}
    </div>
  );
}

export default function AuthBackdrop({ children, isCard = true }) {
  const shellRef = useRef(null);

  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof window === 'undefined') return undefined;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    if (reduceMotion || !finePointer) return undefined;

    let raf = 0;
    let targetX = 0;
    let targetY = 0;

    const applyVars = () => {
      raf = 0;
      el.style.setProperty('--auth-px', targetX.toFixed(3));
      el.style.setProperty('--auth-py', targetY.toFixed(3));
    };

    const handleMove = (e) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetX = Math.max(-1, Math.min(1, ((e.clientX / w) - 0.5) * 2));
      targetY = Math.max(-1, Math.min(1, ((e.clientY / h) - 0.5) * 2));
      if (!raf) raf = window.requestAnimationFrame(applyVars);
    };

    const handleLeave = () => {
      targetX = 0;
      targetY = 0;
      if (!raf) raf = window.requestAnimationFrame(applyVars);
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    document.addEventListener('mouseleave', handleLeave);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseleave', handleLeave);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={shellRef} className="auth-shell">
      {/* Subtle dotted world map + glowing telecom arcs */}
      <div className="auth-map-layer" aria-hidden="true">
        <svg className="auth-world-svg" viewBox="0 0 1440 760" preserveAspectRatio="xMidYMid slice">
          <defs>
            <pattern id="auth-dot-grid" width="7" height="7" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.3" fill="rgba(120, 194, 255, 0.34)" />
            </pattern>
            <linearGradient id="auth-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.08)" />
              <stop offset="50%" stopColor="rgba(125, 211, 252, 0.58)" />
              <stop offset="100%" stopColor="rgba(56, 189, 248, 0.08)" />
            </linearGradient>
            <radialGradient id="auth-node-glow">
              <stop offset="0%" stopColor="#e0f2fe" stopOpacity="1" />
              <stop offset="35%" stopColor="#38bdf8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Continental silhouettes filled with crisp dot matrix */}
          <g fill="url(#auth-dot-grid)">
            {/* North America */}
            <path d="M90,175 L155,135 L255,130 L345,160 L375,205 L330,255 L285,290 L255,335 L235,345 L205,310 L170,285 L125,240 Z" />
            {/* Greenland */}
            <path d="M405,78 L475,68 L498,108 L452,145 L412,128 Z" />
            {/* South America */}
            <path d="M295,380 L365,375 L435,435 L425,505 L385,575 L350,615 L322,555 L302,465 Z" />
            {/* Europe */}
            <path d="M605,155 L675,135 L745,148 L765,192 L725,228 L665,240 L612,225 L595,185 Z" />
            {/* Africa */}
            <path d="M615,275 L710,268 L772,315 L792,375 L762,465 L732,542 L692,520 L662,435 L605,372 L592,312 Z" />
            {/* Middle East & Eurasia */}
            <path d="M768,145 L915,120 L1085,132 L1245,158 L1275,205 L1215,262 L1145,305 L1070,348 L1005,342 L945,358 L895,308 L825,332 L785,282 L755,222 Z" />
            {/* SE Asia Archipelago */}
            <path d="M998,382 L1068,388 L1115,412 L1072,438 L1008,425 Z" />
            {/* Japan */}
            <path d="M1190,228 L1222,235 L1212,282 L1178,278 Z" />
            {/* Australia */}
            <path d="M1098,468 L1195,458 L1248,505 L1228,568 L1152,575 L1095,535 Z" />
          </g>

          {/* Thin curved international links */}
          <g fill="none">
            {TELECOM_ARCS.map((d, i) => (
              <path key={i} d={d} stroke="url(#auth-arc-grad)" strokeWidth="1.2" opacity="0.65" />
            ))}
          </g>

          {/* Glowing pulsing city nodes */}
          <g>
            {CITY_NODES.map((n, idx) => (
              <g key={idx}>
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={n.r * 4.5}
                  fill="url(#auth-node-glow)"
                  className="auth-city-halo"
                  style={{ animationDelay: n.delay }}
                />
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={n.r * 0.75}
                  fill="#e0f2fe"
                  className="auth-city-core"
                  style={{ animationDelay: n.delay }}
                />
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* Soft blue glowing wave at the bottom */}
      <div className="auth-wave-layer" aria-hidden="true">
        <svg className="auth-wave-svg" viewBox="0 0 1440 240" preserveAspectRatio="none">
          <defs>
            <linearGradient id="auth-wave-stroke-1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0284c7" stopOpacity="0.05" />
              <stop offset="28%" stopColor="#38bdf8" stopOpacity="0.9" />
              <stop offset="55%" stopColor="#3b82f6" stopOpacity="0.55" />
              <stop offset="85%" stopColor="#60a5fa" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="auth-wave-fill" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(37, 99, 235, 0.28)" />
              <stop offset="100%" stopColor="rgba(2, 8, 21, 0)" />
            </linearGradient>
            <filter id="auth-wave-glow" x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <path
            d="M0,145 C260,75 460,210 740,175 C1010,140 1200,85 1440,135 L1440,240 L0,240 Z"
            fill="url(#auth-wave-fill)"
          />
          <path
            d="M-40,145 C250,72 455,215 745,175 C1025,135 1215,82 1480,138"
            fill="none"
            stroke="url(#auth-wave-stroke-1)"
            strokeWidth="3.2"
            filter="url(#auth-wave-glow)"
          />
          <path
            d="M-40,178 C310,225 560,115 890,152 C1150,180 1310,118 1480,104"
            fill="none"
            stroke="rgba(56, 189, 248, 0.45)"
            strokeWidth="2"
            filter="url(#auth-wave-glow)"
          />
        </svg>
      </div>

      {/* Centered Floating Glass Stage */}
      <main className="auth-stage">
        {isCard ? (
          <div className="auth-parallax-wrap">
            <div className="auth-entrance-wrap">
              <div className="auth-float-wrap">
                <div className="auth-card-aura" aria-hidden="true" />
                {children}
              </div>
            </div>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
