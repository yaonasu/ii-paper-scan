import React from 'react';
import {ChevronLeft} from 'lucide-react';

interface SubHeaderProps {
  title: string;
  onBack: () => void;
  backLabel?: string;
  dark?: boolean;
  right?: React.ReactNode;
}

/**
 * Uniform compact sub-screen top bar with top-left Back button (>= 44px touch target).
 */
export const SubHeader: React.FC<SubHeaderProps> = ({
  title,
  onBack,
  backLabel = '戻る',
  dark = false,
  right,
}) => {
  return (
    <header
      className={`sticky top-0 z-30 shrink-0 border-b pt-safe ${
        dark
          ? 'border-white/10 bg-[#14171A]/95 text-white backdrop-blur-md'
          : 'border-[#E2E5E9] bg-white/95 text-[#111827] backdrop-blur-md'
      }`}
    >
      <div className="mx-auto flex h-[52px] w-full max-w-6xl items-center justify-between gap-2 px-2 sm:px-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-xl px-2 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 ${
            dark
              ? 'text-gray-100 hover:bg-white/10 focus-visible:ring-emerald-400'
              : 'text-[#374151] hover:bg-[#F3F4F6] focus-visible:ring-[#0F6B56]'
          }`}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          <span className="hidden sm:inline">{backLabel}</span>
        </button>

        <h1 className="min-w-0 flex-1 truncate text-center text-base font-semibold tracking-tight">
          {title}
        </h1>

        <div className="flex min-w-[44px] shrink-0 items-center justify-end">{right}</div>
      </div>
    </header>
  );
};
