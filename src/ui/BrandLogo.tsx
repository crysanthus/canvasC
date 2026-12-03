import { useId } from 'react';

export function BrandLogo({ className = 'w-8 h-8' }: { className?: string }) {
  const uid = useId();
  const bgId = `canvasc-bg-${uid}`;
  const wireId = `canvasc-wire-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e3a8a" />
          <stop offset="50%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id={wireId} x1="14" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="50%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#a5f3fc" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${bgId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="15.25"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="1.5"
      />
      <g fill="#ffffff" fillOpacity="0.16">
        <circle cx="16" cy="16" r="1.2" />
        <circle cx="32" cy="16" r="1.2" />
        <circle cx="48" cy="16" r="1.2" />
        <circle cx="16" cy="32" r="1.2" />
        <circle cx="32" cy="32" r="1.2" />
        <circle cx="48" cy="32" r="1.2" />
        <circle cx="16" cy="48" r="1.2" />
        <circle cx="32" cy="48" r="1.2" />
        <circle cx="48" cy="48" r="1.2" />
      </g>
      <path
        d="M 42 20 C 31 12, 16 18, 16 32 C 16 46, 31 52, 42 44"
        stroke={`url(#${wireId})`}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <rect
        x="37"
        y="13.5"
        width="12.5"
        height="12.5"
        rx="3.5"
        fill="#ffffff"
        stroke="#1d4ed8"
        strokeWidth="2"
      />
      <circle cx="43.5" cy="44" r="6" fill="#38bdf8" stroke="#ffffff" strokeWidth="2.2" />
      <circle cx="16" cy="32" r="3.5" fill="#fde047" stroke="#1e3a8a" strokeWidth="1.5" />
    </svg>
  );
}

export function BrandWordmark({ dark = false }: { dark?: boolean }) {
  return (
    <span
      className={`font-bold tracking-tight ${
        dark ? 'text-white' : 'text-slate-900'
      }`}
    >
      canvas
      <span
        className={
          dark
            ? 'text-transparent bg-clip-text bg-gradient-to-r from-sky-300 to-indigo-300'
            : 'text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600'
        }
      >
        C
      </span>
    </span>
  );
}
