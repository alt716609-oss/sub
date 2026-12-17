import React, { useEffect, useState } from 'react';
import type { PetItem } from '../types';
import { APP_LOGO_IMG } from '../data/mediaAssets';

export function GemIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6 3h12l4 6-10 12L2 9l4-6z" fill="url(#gemGrad)" />
      <path d="M2 9h20M12 21L7 9l5-6 5 6-5 12z" stroke="#bae6fd" strokeWidth="1.1" strokeOpacity="0.6" />
      <defs>
        <linearGradient id="gemGrad" x1="2" y1="3" x2="22" y2="21" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38bdf8" />
          <stop offset="0.5" stopColor="#2563eb" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function PS99FlipLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-1.5 sm:gap-2.5 select-none ${className}`}>
      <div className="relative w-7 h-7 sm:w-9 sm:h-9 rounded-xl overflow-hidden bg-[#090c14] shadow-[0_6px_18px_rgba(56,189,248,0.24)] ring-1 ring-sky-400/40 shrink-0">
        <img
          src={APP_LOGO_IMG}
          alt="99flip logo"
          className="w-full h-full object-cover scale-110"
        />
      </div>
      <span className="font-display text-sm sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
        99<span className="bg-gradient-to-r from-sky-300 to-emerald-300 bg-clip-text text-transparent">flip</span>
      </span>
    </div>
  );
}

export function AvatarImage({
  src,
  username,
  sizeClass = 'w-9 h-9',
  className = '',
}: {
  src?: string;
  username: string;
  sizeClass?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initial = (username || '?').slice(0, 2).toUpperCase();

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-gradient-to-br from-slate-700 to-slate-800 border border-slate-600/60 flex items-center justify-center text-xs font-bold text-slate-200 shrink-0 ${className}`}
        aria-label={username}
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={username}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-lg object-cover bg-slate-800 border border-slate-700/80 shrink-0 ${className}`}
    />
  );
}

export function PetThumbnail({
  pet,
  sizeClass = 'w-10 h-10',
}: {
  pet: PetItem;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [pet.imageUrl]);

  if (pet.imageUrl && !failed) {
    return (
      <img
        src={pet.imageUrl}
        alt={pet.name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-lg object-cover border border-slate-700/80 bg-slate-900 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-lg border border-slate-700/80 flex items-center justify-center shrink-0 relative overflow-hidden`}
      style={{
        background: `radial-gradient(circle at 30% 30%, ${pet.accentColor}38, #0f172a 80%)`,
      }}
      title={pet.name}
    >
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" style={{ color: pet.accentColor }}>
        <rect x="4" y="5" width="16" height="14" rx="4" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="9.5" cy="11" r="1.4" fill="currentColor" />
        <circle cx="14.5" cy="11" r="1.4" fill="currentColor" />
        <path d="M9.5 14.8c1.3 1 3.7 1 5 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}
