import React from 'react';

interface DocConvertLogoProps {
  compact?: boolean;
  small?: boolean;
  darkBg?: boolean;
}

export function DocConvertLogo({ compact = false, small = false, darkBg = false }: DocConvertLogoProps) {
  return (
    <div className="inline-flex items-center gap-2 select-none">
      <div
        className={`${
          small ? 'w-7 h-7 rounded-md' : 'w-8 h-8 rounded-lg'
        } bg-[#1463FF] flex items-center justify-center shrink-0`}
      >
        <svg viewBox="0 0 24 24" className={small ? 'w-4 h-4' : 'w-5 h-5'} fill="none" aria-hidden="true">
          <path d="M6 3.5h8.2L18.5 7.8v11.7a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 6 3.5Z" fill="#FFFFFF" />
          <path d="M14 3.5v3.5a1 1 0 0 0 1 1h3.5" fill="#BDD4FF" />
          <path d="M8.5 12h6.2m0 0-2-2m2 2-2 2" stroke="#1463FF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15.5 16.5H9.3m0 0 2-2m-2 2 2 2" stroke="#081B41" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {!compact && (
        <span
          className={`font-display font-bold tracking-tight leading-none whitespace-nowrap ${
            darkBg ? 'text-white' : 'text-[#0B1D47]'
          } ${small ? 'text-[15px]' : 'text-lg'}`}
        >
          doc<span className={darkBg ? 'text-[#60A5FA]' : 'text-[#1463FF]'}>.convert</span>
        </span>
      )}
    </div>
  );
}
