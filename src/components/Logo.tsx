import React from 'react';

interface LogoProps {
  compact?: boolean;
  lightText?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ compact = false, lightText = false }) => {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="32" height="32" rx="6" fill="#0C2340" />
        {/* Subtle national accent trim along bottom inner edge */}
        <rect x="6" y="27.5" width="8" height="2" rx="0.5" fill="#CE1126" />
        <rect x="14" y="27.5" width="8" height="2" rx="0.5" fill="#FCD116" />
        <rect x="22" y="27.5" width="8" height="2" rx="0.5" fill="#006B3F" />
        {/* Verification ledger & checkmark glyph */}
        <path
          d="M10 10.5H26M10 15H20M10 19.5H16"
          stroke="#E2E8F0"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M19.5 20L22 22.5L26.5 17"
          stroke="#FCD116"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span
          className={`text-lg font-bold tracking-tight whitespace-nowrap shrink-0 ${
            lightText ? 'text-white' : 'text-[#0C2340]'
          }`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          DVLA Desk
        </span>
      )}
    </div>
  );
};
