import { useEffect, useState } from 'react';
import {
  WORLD_MAP_VIEWBOX,
  WORLD_MAP_PATH,
  TELECOM_HUBS,
  TELECOM_ARCS
} from '../data/loginWorldMap';

export function MailIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="11" width="15" height="9.5" rx="2.5" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </svg>
  );
}

export function EyeIcon({ open }) {
  return open ? (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6.5 0-10-8-10-8a19.7 19.7 0 0 1 5.06-6.94" />
      <path d="M9.9 4.24A10.6 10.6 0 0 1 12 4c6.5 0 10 8 10 8a19.6 19.6 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  ) : (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return (
    <div className="auth-shell">
      {/* Layer 1 (z-index: 1): Real Robinson world map + telecom hub network */}
      <div className="auth-map-layer" aria-hidden="true">
        <div className="auth-center-aura" />
        <svg className="auth-world-svg" viewBox={WORLD_MAP_VIEWBOX} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="auth-land-fill" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00CFFF" stopOpacity="0.08" />
              <stop offset="50%" stopColor="#0066FF" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#00CFFF" stopOpacity="0.09" />
            </linearGradient>
            {/* Single group blur under sharp borders so country paths glow without per-country filters */}
            <filter id="auth-map-glow" x="-5%" y="-5%" width="110%" height="110%">
              <feGaussianBlur stdDeviation="2.2" />
            </filter>
            <linearGradient id="auth-arc-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00CFFF" stopOpacity="0.12" />
              <stop offset="50%" stopColor="#00CFFF" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#0066FF" stopOpacity="0.14" />
            </linearGradient>
            <radialGradient id="auth-hub-halo">
              <stop offset="0%" stopColor="#E0F7FF" stopOpacity="0.95" />
              <stop offset="35%" stopColor="#00CFFF" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#0066FF" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Pass 1: Soft cyan/electric-blue continental fill + blurred glow border */}
          <path
            d={WORLD_MAP_PATH}
            fill="url(#auth-land-fill)"
            stroke="#00CFFF"
            strokeOpacity="0.22"
            strokeWidth="2.1"
            strokeLinejoin="round"
            filter="url(#auth-map-glow)"
          />

          {/* Pass 2: Sharp 0.6px real geographic borders */}
          <path
            d={WORLD_MAP_PATH}
            fill="none"
            stroke="#00CFFF"
            strokeOpacity="0.40"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />

          {/* Curved intercontinental telecom arcs + smooth moving data packets */}
          <g fill="none">
            {TELECOM_ARCS.map(arc => (
              <g key={arc.id} className={arc.mobile ? 'auth-net-all' : 'auth-net-desktop'}>
                <path
                  d={arc.d}
                  stroke="url(#auth-arc-stroke)"
                  strokeWidth="0.85"
                  strokeOpacity="0.65"
                />
                {!reducedMotion && (
                  <circle r="1.9" fill="#E0F7FF" className="auth-arc-packet">
                    <animateMotion
                      path={arc.d}
                      dur={arc.dur}
                      begin={arc.begin}
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
              </g>
            ))}
          </g>

          {/* Real lat/lon projected telecom hub nodes (soft twinkle + pulsing halos on major hubs) */}
          <g>
            {TELECOM_HUBS.map(hub => (
              <g key={hub.id} className={hub.mobile ? 'auth-net-all' : 'auth-net-desktop'}>
                {hub.major && (
                  <circle
                    cx={hub.x}
                    cy={hub.y}
                    r="11"
                    fill="url(#auth-hub-halo)"
                    className="auth-city-halo"
                    style={{ animationDelay: hub.delay, animationDuration: hub.dur }}
                  />
                )}
                <circle
                  cx={hub.x}
                  cy={hub.y}
                  r={hub.major ? 2.4 : 1.75}
                  fill="#DDF7FF"
                  className="auth-city-core"
                  style={{ animationDelay: hub.delay, animationDuration: hub.dur }}
                />
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* Layer 2 (z-index: 2): Slow flowing bottom waves STRICTLY behind the card */}
      <div className="auth-wave-layer" aria-hidden="true">
        <svg className="auth-wave-svg" viewBox="0 0 1440 210" preserveAspectRatio="none">
          <defs>
            <linearGradient id="auth-wave-c1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0066FF" stopOpacity="0.06" />
              <stop offset="28%" stopColor="#00CFFF" stopOpacity="0.72" />
              <stop offset="56%" stopColor="#0066FF" stopOpacity="0.48" />
              <stop offset="82%" stopColor="#00CFFF" stopOpacity="0.68" />
              <stop offset="100%" stopColor="#0066FF" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id="auth-wave-c2" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7665FF" stopOpacity="0.04" />
              <stop offset="35%" stopColor="#0088FF" stopOpacity="0.52" />
              <stop offset="70%" stopColor="#00CFFF" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#0066FF" stopOpacity="0.04" />
            </linearGradient>
            <linearGradient id="auth-wave-band" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(0, 102, 255, 0.22)" />
              <stop offset="100%" stopColor="rgba(2, 13, 33, 0)" />
            </linearGradient>
            <filter id="auth-wave-soft" x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <path
            d="M0,128 C280,68 510,185 780,145 C1060,105 1240,72 1440,120 L1440,210 L0,210 Z"
            fill="url(#auth-wave-band)"
          />
          <path
            className="auth-wave-path auth-wave-path-1"
            d="M-60,126 C240,64 490,188 780,142 C1050,98 1245,68 1500,122"
            fill="none"
            stroke="url(#auth-wave-c1)"
            strokeWidth="2.4"
            filter="url(#auth-wave-soft)"
          />
          <path
            className="auth-wave-path auth-wave-path-2"
            d="M-60,154 C280,194 560,96 860,136 C1130,172 1310,116 1500,96"
            fill="none"
            stroke="url(#auth-wave-c2)"
            strokeWidth="1.8"
            filter="url(#auth-wave-soft)"
          />
          <path
            className="auth-wave-path auth-wave-path-3"
            d="M-60,174 C310,122 610,192 940,152 C1190,124 1340,152 1500,136"
            fill="none"
            stroke="rgba(0, 207, 255, 0.34)"
            strokeWidth="1.3"
            filter="url(#auth-wave-soft)"
          />
        </svg>
      </div>

      {/* Layer 3 (z-index: 10): Centered floating card */}
      <main className="auth-stage">
        {isCard ? (
          <div className="auth-entrance-wrap">
            <div className="auth-float-wrap">
              <div className="auth-card-aura" aria-hidden="true" />
              {children}
            </div>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
