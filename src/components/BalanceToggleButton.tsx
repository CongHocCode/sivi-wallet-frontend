import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useBalancePrivacy } from '../lib/privacyContext';

interface BalanceToggleButtonProps {
  variant?: 'light' | 'dark' | 'subtle';
  showLabel?: boolean;
  className?: string;
}

export const BalanceToggleButton: React.FC<BalanceToggleButtonProps> = ({
  variant = 'subtle',
  showLabel = false,
  className = '',
}) => {
  const { isBalanceHidden, toggleBalanceVisibility } = useBalancePrivacy();

  const styleClass =
    variant === 'dark'
      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
      : variant === 'light'
        ? 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs';

  const label = isBalanceHidden ? 'Hiện số dư' : 'Ẩn số dư';

  return (
    <button
      type="button"
      onClick={toggleBalanceVisibility}
      aria-pressed={isBalanceHidden}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl transition cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-500 ${
        showLabel ? 'px-3 py-2 text-xs font-bold' : 'p-2'
      } ${styleClass} ${className}`}
    >
      {isBalanceHidden ? (
        <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      ) : (
        <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
      )}
      {showLabel && <span>{label}</span>}
    </button>
  );
};

