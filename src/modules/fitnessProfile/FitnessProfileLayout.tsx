import { isAxiosError } from 'axios';
import { RefreshCw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import FitnessNavigation from './FitnessNavigation';

export function FitnessProfilePage({
  title,
  subtitle,
  heroBackground,
  badgeText = 'ACTIVITY & WELLNESS',
  actionButton,
  children,
}: {
  title: string;
  subtitle?: string;
  heroBackground?: string;
  badgeText?: string;
  actionButton?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-[calc(100vh-5rem)] bg-gradient-to-b from-[#F6F8FE] via-[#F8FAFF] to-[#F2F4FC] px-3 py-5 pb-24 sm:px-6 sm:py-7 sm:pb-12 lg:px-8">
      <div className="mx-auto w-full max-w-[1360px]">
        {/* Complete Hero Banner Matching Asset Specification */}
        <div className="relative mb-6 min-h-[230px] sm:min-h-[260px] md:min-h-[280px] lg:min-h-[285px] overflow-hidden rounded-[26px] border border-violet-100/90 bg-[#FAF8FF] p-6 shadow-[0_10px_32px_rgba(108,92,231,0.06)] sm:p-8 flex items-center">
          {heroBackground && (
            <img
              src={heroBackground}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: 'right top' }}
            />
          )}

          {/* Left Content HTML over blank left area */}
          <div className="relative z-10 max-w-xl">
            <span className="text-[11px] font-black uppercase tracking-widest text-[#7C3AED]">
              {badgeText}
            </span>
            <h1 className="mt-1.5 text-3xl font-black tracking-tight text-[#172033] sm:text-4xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1.5 text-xs font-medium text-slate-500 sm:text-sm">
                {subtitle}
              </p>
            )}

            {/* Inline Navigation Pills */}
            <div className="mt-5">
              <FitnessNavigation />
            </div>
          </div>

          {actionButton && (
            <div className="relative z-10 ml-auto hidden sm:flex items-center gap-2 self-start pt-2">
              {actionButton}
            </div>
          )}
        </div>

        {children}
      </div>
    </div>
  );
}

export function FitnessCard({
  title,
  subtitle,
  icon: Icon,
  iconImg,
  bgImage,
  badge,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon | string;
  iconImg?: string;
  bgImage?: string;
  badge?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`relative min-w-0 overflow-hidden rounded-[24px] border border-[#E8ECF5] bg-white p-5 shadow-[0_8px_24px_rgba(27,39,74,0.04)] transition-all duration-300 hover:shadow-[0_12px_28px_rgba(27,39,74,0.06)] sm:p-6 ${className}`}
    >
      {bgImage && (
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.04]"
          style={{ backgroundImage: `url(${bgImage})` }}
          aria-hidden="true"
        />
      )}

      <div className="relative mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {iconImg ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-[#6C5CE7]">
              <img src={iconImg} alt="" aria-hidden="true" className="h-4.5 w-4.5 object-contain" />
            </span>
          ) : typeof Icon === 'string' ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-[#6C5CE7]">
              <img src={Icon} alt="" aria-hidden="true" className="h-4.5 w-4.5 object-contain" />
            </span>
          ) : Icon ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-[#6C5CE7]">
              <Icon className="h-4.5 w-4.5" />
            </span>
          ) : null}
          <div>
            <h2 className="text-sm font-bold tracking-tight text-[#172033] sm:text-base">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs font-medium text-slate-500">{subtitle}</p>}
          </div>
        </div>

        {badge && <div className="flex items-center gap-2">{badge}</div>}
        {action && <div className="flex items-center gap-2">{action}</div>}
      </div>

      <div className="relative">{children}</div>
    </section>
  );
}

export function FitnessQueryFeedback({
  query,
  label,
}: {
  query: {
    isLoading: boolean;
    isPaused: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetch: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
  };
  label: string;
}) {
  if (query.isPaused) {
    return (
      <div role="status" className="mb-4 rounded-xl border border-amber-200/80 bg-amber-50/90 p-4 text-xs font-semibold text-amber-900">
        Waiting for internet connection to sync {label.toLowerCase()}.
      </div>
    );
  }

  if (query.isLoading) {
    return (
      <div role="status" className="mb-4 flex items-center justify-center gap-2 rounded-2xl bg-violet-50/70 p-6 text-xs font-bold text-violet-700 animate-pulse">
        <RefreshCw className="h-4 w-4 animate-spin text-violet-600" />
        <span>{label}…</span>
      </div>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="mb-4 rounded-2xl border border-rose-100 bg-rose-50/80 p-4 text-xs font-semibold text-rose-900 shadow-sm">
        <p>{fitnessErrorMessage(query.error)}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-bold text-rose-700 shadow-2xs hover:bg-rose-50 disabled:opacity-50"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return null;
}

export function fitnessErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401 || status === 403) return 'Authentication expired. Please log in again.';
    if (status === 404) return 'Requested fitness record was not found.';
    if (status && status >= 500) return 'Fitness service is temporarily unavailable. Please retry.';
    if (error.response?.data && typeof error.response.data === 'object' && 'message' in error.response.data) {
      return String(error.response.data.message);
    }
  }
  return error instanceof Error ? error.message : 'An unexpected error occurred.';
}

export const fitnessInputClass =
  'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-[#6C5CE7] focus:ring-1 focus:ring-[#6C5CE7] focus:outline-none';

export const fitnessButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B4BF7] to-[#6015D9] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-[#6C5CE7]/30 transition-all hover:bg-[#6015D9] disabled:opacity-60';
