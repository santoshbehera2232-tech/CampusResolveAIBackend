import React from 'react';

export function BrandMark({ className = 'w-8 h-8' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="brand-logo-bg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2942F0" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id="brand-logo-spark" x1="38" y1="10" x2="54" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#A5F3FC" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#brand-logo-bg)" />
      <path
        d="M32 13L48 19.5V31C48 41.2 41.1 48.6 32 52C22.9 48.6 16 41.2 16 31V19.5L32 13Z"
        fill="white"
        fillOpacity="0.14"
        stroke="white"
        strokeOpacity="0.35"
        strokeWidth="2"
      />
      <path
        d="M23.5 32.5L29.5 38.5L41.5 25.5"
        stroke="white"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M48 12L49.7 16.3L54 18L49.7 19.7L48 24L46.3 19.7L42 18L46.3 16.3L48 12Z"
        fill="url(#brand-logo-spark)"
      />
    </svg>
  );
}

export function BrandLogo({ size = 'md' }) {
  const iconClass = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const textClass = size === 'sm' ? 'text-base' : 'text-lg';
  return (
    <span className={`inline-flex items-center gap-2.5 font-bold tracking-tight text-slate-900 dark:text-white ${textClass}`}>
      <BrandMark className={`${iconClass} shrink-0 shadow-sm rounded-lg`} />
      <span>
        CampusResolve <span className="text-brand-600 dark:text-brand-400">AI</span>
      </span>
    </span>
  );
}
