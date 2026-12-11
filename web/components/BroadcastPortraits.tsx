import React from 'react';
import type {AthleteId} from '../types';

/**
 * Expressive circular cartoon SVG portrait for John (brown swept hair,
 * black-and-white kit) and Mary (blue-purple hair with ponytail, bright orange kit).
 */
export function AthletePortrait({
  athlete,
  size = 36,
  highlighted = false,
}: {
  athlete: AthleteId;
  size?: number;
  highlighted?: boolean;
}) {
  const isJohn = athlete === 'john';
  const ringColor = isJohn ? '#38bdf8' : '#f97316';
  const bgTop = isJohn ? '#0284c7' : '#9333ea';
  const bgBot = isJohn ? '#0f172a' : '#f97316';

  return (
    <div
      style={{
        width: size,
        height: size,
        borderColor: highlighted ? '#facc15' : ringColor,
      }}
      className={`rounded-full overflow-hidden shrink-0 border-2 shadow-md ${
        highlighted ? 'ring-2 ring-yellow-300/70' : ''
      }`}>
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="block w-full h-full">
        <defs>
          <linearGradient id={`bg-${athlete}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={bgTop} />
            <stop offset="100%" stopColor={bgBot} />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill={`url(#bg-${athlete})`} />

        {/* Shoulders & Singlet */}
        {isJohn ? (
          <>
            <path d="M12 64 C14 48, 50 48, 52 64 Z" fill="#18181b" />
            <path d="M23 51 L41 51 L38 64 L26 64 Z" fill="#f8fafc" />
          </>
        ) : (
          <>
            <path d="M12 64 C14 48, 50 48, 52 64 Z" fill="#f97316" />
            <path d="M25 52 L39 52 L37 64 L27 64 Z" fill="#fef3c7" />
          </>
        )}

        {/* Back hair / Ponytail for Mary */}
        {!isJohn && (
          <>
            <ellipse cx="48" cy="28" rx="11" ry="13" fill="#5b21b6" />
            <ellipse cx="16" cy="30" rx="8" ry="11" fill="#4c1d95" />
          </>
        )}

        {/* Neck */}
        <rect
          x="27"
          y="42"
          width="10"
          height="10"
          rx="4"
          fill={isJohn ? '#f2b88f' : '#f6c39e'}
        />

        {/* Ears */}
        <circle cx="16" cy="30" r="4.5" fill={isJohn ? '#f2b88f' : '#f6c39e'} />
        <circle cx="48" cy="30" r="4.5" fill={isJohn ? '#f2b88f' : '#f6c39e'} />

        {/* Oversized cartoon head */}
        <ellipse
          cx="32"
          cy="30"
          rx="16"
          ry="17"
          fill={isJohn ? '#f6c49e' : '#fad0b1'}
        />

        {/* Hair sculpted top */}
        {isJohn ? (
          <>
            <path
              d="M15 26 C15 11, 49 10, 49 26 C46 19, 39 18, 30 19 C22 20, 18 22, 15 26 Z"
              fill="#6b3e26"
            />
            <path
              d="M21 15 C28 9, 43 11, 46 19 C39 15, 30 15, 21 15 Z"
              fill="#8b5536"
            />
          </>
        ) : (
          <>
            <path
              d="M15 28 C14 11, 50 11, 49 28 C44 19, 36 16, 26 20 C20 22, 17 24, 15 28 Z"
              fill="#6d28d9"
            />
            <path
              d="M19 19 C26 12, 40 12, 46 20"
              stroke="#38bdf8"
              strokeWidth="3.2"
              fill="none"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Eyebrows */}
        <path
          d={isJohn ? 'M21 24 L28 25.5' : 'M21 25 Q24.5 22.5 28 24.5'}
          stroke={isJohn ? '#4a2918' : '#4c1d95'}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d={isJohn ? 'M43 24 L36 25.5' : 'M43 25 Q39.5 22.5 36 24.5'}
          stroke={isJohn ? '#4a2918' : '#4c1d95'}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />

        {/* Expressive Eyes */}
        <ellipse cx="25" cy="30" rx="3.8" ry="4.4" fill="#ffffff" />
        <ellipse cx="39" cy="30" rx="3.8" ry="4.4" fill="#ffffff" />
        <circle cx="25.8" cy="30.2" r="2.2" fill="#1e293b" />
        <circle cx="39.8" cy="30.2" r="2.2" fill="#1e293b" />
        <circle cx="26.6" cy="29.1" r="0.9" fill="#ffffff" />
        <circle cx="40.6" cy="29.1" r="0.9" fill="#ffffff" />

        {/* Rosy cheeks */}
        <ellipse cx="20.5" cy="35" rx="2.6" ry="1.5" fill="#fb7185" opacity="0.45" />
        <ellipse cx="43.5" cy="35" rx="2.6" ry="1.5" fill="#fb7185" opacity="0.45" />

        {/* Nose */}
        <path
          d="M31 32 Q32.5 34.5 31 35.5"
          stroke="#c9855e"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />

        {/* Confident athletic smile */}
        <path
          d="M25.5 38 Q32 43.5 38.5 38 Z"
          fill="#ffffff"
          stroke="#9a3412"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}

/**
 * Tall vertical colored Power Meter (styled after bright cartoon sports broadcast HUD).
 * Placed safely away from bottom-corner touch buttons (zero overlap).
 */
export function VerticalPowerMeter({
  value,
  surgeActive,
  surgeReady,
  compact = false,
}: {
  value: number;
  surgeActive: boolean;
  surgeReady: boolean;
  compact?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={`pointer-events-none flex flex-col items-center gap-1 select-none ${
        compact ? 'w-7' : 'w-9'
      }`}>
      <div
        className={`text-[9px] font-black tracking-wider uppercase px-1 py-0.5 rounded-full border shadow ${
          surgeActive
            ? 'bg-cyan-400 text-slate-950 border-white animate-pulse'
            : surgeReady
              ? 'bg-amber-400 text-slate-950 border-white animate-bounce'
              : 'bg-slate-900/75 text-sky-200 border-white/30'
        }`}>
        {surgeActive ? 'MAX' : surgeReady ? 'GO!' : 'PWR'}
      </div>
      <div
        className={`relative ${
          compact ? 'w-4 h-28' : 'w-5 h-40'
        } rounded-full bg-slate-950/75 border-2 ${
          surgeActive
            ? 'border-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.9)]'
            : surgeReady
              ? 'border-yellow-300 shadow-[0_0_12px_rgba(250,204,21,0.85)]'
              : 'border-white/60'
        } overflow-hidden p-0.5 flex flex-col justify-end`}>
        {/* 50% Ready threshold tick */}
        <div className="absolute left-0 right-0 bottom-1/2 h-[2px] bg-white/75 z-10" />
        <div
          style={{
            height: `${clamped}%`,
            background: surgeActive
              ? 'linear-gradient(to top, #06b6d4, #22d3ee, #facc15)'
              : 'linear-gradient(to top, #22c55e 0%, #eab308 50%, #f97316 80%, #ef4444 100%)',
          }}
          className="w-full rounded-full transition-[height] duration-75"
        />
      </div>
      <div className="text-[9px] font-extrabold text-white drop-shadow bg-slate-900/70 px-1 rounded">
        {Math.round(clamped)}%
      </div>
    </div>
  );
}
