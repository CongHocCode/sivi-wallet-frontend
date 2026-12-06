import React, { useId } from 'react';

export interface SiviLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showTagline?: boolean;
  taglineText?: string;
  variant?: 'default' | 'light';
}

export const SiviLogoIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 36,
  className = '',
}) => {
  const uniqueId = useId().replace(/:/g, '');
  const bgGradId = `sivi-bg-${uniqueId}`;
  const sparkGradId = `sivi-spark-${uniqueId}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
    >
      <defs>
        <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id={sparkGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
      </defs>

      <rect width="64" height="64" rx="16" fill={`url(#${bgGradId})`} />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="15"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeOpacity="0.25"
        fill="none"
      />

      <rect
        x="13"
        y="19"
        width="38"
        height="28"
        rx="6"
        fill="#0F172A"
        stroke="#F8FAFC"
        strokeWidth="1.5"
      />

      <path
        d="M19 19H45C46.1 19 47 19.9 47 21V23C47 21.9 46.1 21 45 21H19C17.9 21 17 21.9 17 23V21C17 19.9 17.9 19 19 19Z"
        fill="#10B981"
      />

      <rect
        x="41"
        y="28"
        width="11"
        height="10"
        rx="3"
        fill="#1E293B"
        stroke="#F8FAFC"
        strokeWidth="1"
      />
      <circle cx="46.5" cy="33" r="2.2" fill="#F8FAFC" />
      <circle cx="46.5" cy="33" r="1.1" fill="#10B981" />

      <path
        d="M26 23 C26 28 21 32 16 32 C21 32 26 36 26 41 C26 36 31 32 36 32 C31 32 26 28 26 23 Z"
        fill={`url(#${sparkGradId})`}
      />

      <path
        d="M48 9 C48 11.5 45.8 13.5 43.5 13.5 C45.8 13.5 48 15.5 48 18 C48 15.5 50.2 13.5 52.5 13.5 C50.2 13.5 48 11.5 48 9 Z"
        fill="#FEF08A"
      />
    </svg>
  );
};

export const SiviLogo: React.FC<SiviLogoProps> = ({
  className = '',
  size = 'md',
  showText = true,
  showTagline = false,
  taglineText = 'Quản lý chi tiêu & Sổ nợ',
  variant = 'default',
}) => {
  const sizeMap = {
    sm: { icon: 32, title: 'text-sm sm:text-base', tag: 'text-[10px]' },
    md: { icon: 38, title: 'text-base sm:text-lg', tag: 'text-[11px]' },
    lg: { icon: 46, title: 'text-xl sm:text-2xl', tag: 'text-xs' },
  };

  const dims = sizeMap[size];

  const titleColor = variant === 'light' ? 'text-white' : 'text-slate-900';
  const accentColor = variant === 'light' ? 'text-emerald-300' : 'text-emerald-600';
  const tagColor = variant === 'light' ? 'text-slate-300' : 'text-slate-500';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <SiviLogoIcon size={dims.icon} />
      {showText && (
        <div className="flex flex-col leading-none">
          <div className={`font-black tracking-tight flex items-center gap-1 ${dims.title} ${titleColor}`}>
            <span>SIVI</span>
            <span className={accentColor}>WALLET</span>
          </div>
          {showTagline && taglineText && (
            <span className={`font-medium ${dims.tag} ${tagColor} mt-1`}>
              {taglineText}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

