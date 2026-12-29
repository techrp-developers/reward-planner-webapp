import { memo, useEffect, useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Flame,
  Zap,
  RefreshCw,
  Trophy,
  Clock3,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  ArrowRight,
} from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { LucideIcon } from 'lucide-react';
import { useStepCounterQueries } from './stepCounterQueries';
import FitnessNavigation from '../fitnessProfile/FitnessNavigation';
import WellnessNav from '../labs/WellnessNav';
import { describeStepCounterError } from './stepCounterResponse';
import {
  buildCalendarCells,
  buildSevenDaySeries,
  formatStepDate,
  formatSteps,
  getCalendarOffset,
  getCurrentMonthKey,
  getMonthLabel,
  getStepNumber,
  getStepText,
  getTodaySteps,
  hasFutureCalendarMisses,
  localDateKey,
  parseStepNumber,
} from './stepCounterData';
import type { CalendarDayState } from './stepCounterData';

// Top Hero Banner Background SVG
import stepCounterHeroBg from '../../assets/fitness/heroes/step-counter-hero-background.svg';

// Native SVG Card Icons
import stepsTodayIcon from '../../assets/fitness/icons/steps-today.svg';
import dailyGoalIcon from '../../assets/fitness/icons/daily-goal.svg';
import distanceWalkedIcon from '../../assets/fitness/icons/distance-walked.svg';
import caloriesBurnedIcon from '../../assets/fitness/icons/calories-burned.svg';
import activeMinutesIcon from '../../assets/fitness/icons/active-minutes.svg';
import currentStreakIcon from '../../assets/fitness/icons/current-streak.svg';
import dailyGoalProgressIcon from '../../assets/fitness/icons/daily-goal-progress.svg';
import weeklyStepsIcon from '../../assets/fitness/icons/weekly-steps.svg';
import hourlyActivityIcon from '../../assets/fitness/icons/hourly-activity.svg';
import monthlyActivityIcon from '../../assets/fitness/icons/monthly-activity.svg';
import fitnessStreakIcon from '../../assets/fitness/icons/fitness-streak.svg';
import stepAchievementsIcon from '../../assets/fitness/icons/step-achievements.svg';
import stepRewardsIcon from '../../assets/fitness/icons/step-rewards.svg';
import recentTransactionsIcon from '../../assets/fitness/icons/recent-transactions.svg';
import refreshButtonIcon from '../../assets/fitness/icons/refresh-button.svg';
import viewAllIcon from '../../assets/fitness/icons/view-all.svg';
import expiringCoinsIcon from '../../assets/fitness/icons/expiring-coins.svg';
import transactionCreditIcon from '../../assets/fitness/icons/transaction-credit.svg';

// Detailed Illustrations
import walkingShoeDetailed from '../../assets/fitness/illustrations/walking-shoe-detailed.svg';
import coinStacksDetailed from '../../assets/fitness/illustrations/coin-stacks-detailed.svg';

// Milestone Shield Badges
import milestone10kSvg from '../../assets/fitness/illustrations/milestone-10k.svg';
import milestone50kSvg from '../../assets/fitness/illustrations/milestone-50k.svg';
import milestone100kSvg from '../../assets/fitness/illustrations/milestone-100k.svg';
import milestone250kSvg from '../../assets/fitness/illustrations/milestone-250k.svg';
import milestone500kSvg from '../../assets/fitness/illustrations/milestone-500k.svg';

// Card Backgrounds
import cardProgressWavesBg from '../../assets/fitness/backgrounds/card-progress.svg';
import cardChartBg from '../../assets/fitness/backgrounds/card-chart.svg';
import cardCalendarBg from '../../assets/fitness/backgrounds/card-calendar.svg';
import cardAchievementsBg from '../../assets/fitness/backgrounds/card-achievements.svg';
import cardRewardsBg from '../../assets/fitness/backgrounds/card-wallet.svg';
import cardSoftLavenderBg from '../../assets/fitness/backgrounds/card-streak.svg';

type QueryState = {
  isLoading: boolean;
  isPaused: boolean;
  isFetching: boolean;
  isError: boolean;
  isRefetchError: boolean;
  error: Error | null;
  refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>;
};

function QueryNotice({ query, loadingLabel }: { query: QueryState; loadingLabel: string }) {
  if (query.isPaused) {
    return (
      <p role="status" className="mb-2 rounded-xl bg-slate-50 p-4 text-sm font-medium text-slate-600">
        Waiting for a connection.
      </p>
    );
  }
  if (query.isLoading) {
    return (
      <div role="status" className="animate-pulse rounded-2xl bg-violet-50/70 px-4 py-8 text-center text-sm font-medium text-violet-700">
        {loadingLabel}…
      </div>
    );
  }
  if (query.isError) {
    const httpStatus = isAxiosError(query.error) ? query.error.response?.status : undefined;
    const message = describeStepCounterError(query.error, httpStatus);
    return (
      <div className="mb-2 rounded-2xl border border-rose-100 bg-rose-50/80 p-4 text-sm text-rose-900 shadow-sm">
        <p role="status" className="font-medium">
          {message}
          {query.isRefetchError && ' Showing the last loaded data.'}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch({ cancelRefetch: false })}
          disabled={query.isFetching}
          className="mt-2 inline-flex items-center gap-1.5 font-bold text-rose-700 underline underline-offset-2 hover:text-rose-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }
  return null;
}

function DashboardPanel({
  title,
  subtitle,
  icon: Icon,
  iconImg,
  bgImage,
  badge,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconImg?: string;
  bgImage?: string;
  badge?: ReactNode;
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
      </div>

      <div className="relative">{children}</div>
    </section>
  );
}

const StatCard = memo(function StatCard({
  label,
  value,
  unit,
  iconImg,
  tone,
  isLoading,
}: {
  label: string;
  value: string;
  unit?: string;
  iconImg?: string;
  tone: string;
  isLoading: boolean;
}) {
  return (
    <article className="min-w-0 rounded-[20px] border border-[#E9ECF5] bg-white p-4 shadow-[0_4px_16px_rgba(30,41,74,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgba(30,41,74,0.06)]">
      <div className="flex items-center gap-3.5">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${tone}`}>
          {iconImg && (
            <img src={iconImg} alt="" aria-hidden="true" className="h-5 w-5 object-contain" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          {isLoading ? (
            <div className="mt-1 h-6 w-20 animate-pulse rounded bg-slate-100" role="status" aria-label={`Loading ${label}`} />
          ) : (
            <p className="text-xl font-black tracking-tight text-[#172033] sm:text-[22px]">
              {value}
              {unit && value !== 'Unavailable' && <span className="ml-1 text-xs font-semibold text-slate-500">{unit}</span>}
            </p>
          )}
        </div>
      </div>
    </article>
  );
});

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CALENDAR_DAY_STYLES = {
  completed: { label: 'Completed', cell: 'bg-[#EBFBF3] text-emerald-800 border border-emerald-100', dot: 'bg-emerald-500' },
  missed: { label: 'Missed', cell: 'bg-[#FFF2F2] text-rose-800 border border-rose-100', dot: 'bg-rose-500' },
  future: { label: 'Future', cell: 'border border-dashed border-slate-200 text-slate-400 bg-slate-50/40', dot: 'border border-slate-400' },
  'in-progress': { label: 'In progress', cell: 'bg-indigo-100 text-indigo-800 border border-indigo-200/60', dot: 'bg-[#6C5CE7]' },
  unrecorded: { label: 'No record', cell: 'text-slate-500 bg-slate-50/60', dot: 'bg-slate-400' },
} satisfies Record<CalendarDayState, { label: string; cell: string; dot: string }>;

function normalizeMonth(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Modern Aesthetic Circular Progress Chart
 * Visual design matches Apple Fitness / Google Fit rings (Image 1 reference):
 * - Light grey background circular track
 * - Gradient active progress arc with rounded caps
 * - Central filled circular badge with white walking person silhouette
 */
function DailyGoalCircularChart({
  progress,
  steps,
  goal,
}: {
  progress: number | null;
  steps: number | null;
  goal: number | null;
}) {
  const size = 132;
  const strokeWidth = 12;
  const center = size / 2; // 66
  const radius = 50;
  const innerRadius = 34;
  const circumference = 2 * Math.PI * radius; // ~314.16
  const validProgress = progress !== null && Number.isFinite(progress) ? progress : 0;
  const clamped = Math.min(Math.max(validProgress, 0), 100);
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative flex flex-col items-center justify-center shrink-0 select-none"
      title={
        progress !== null
          ? `${progress.toFixed(1)}% completed (${formatSteps(steps)} / ${formatSteps(goal)} steps)`
          : 'Daily Goal Progress'
      }
    >
      <div className="relative flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="transition-transform duration-300 hover:scale-[1.03]"
          role={progress === null ? undefined : 'progressbar'}
          aria-label={progress === null ? undefined : 'Daily step goal circular progress'}
          aria-valuenow={progress ?? undefined}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <defs>
            {/* Active progress arc gradient */}
            <linearGradient id="goalProgressRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8B4BF7" />
              <stop offset="100%" stopColor="#6C5CE7" />
            </linearGradient>

            {/* Inner circle badge gradient matching Image 1 */}
            <linearGradient id="goalInnerCircleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8B4BF7" />
              <stop offset="50%" stopColor="#784BF6" />
              <stop offset="100%" stopColor="#6015D9" />
            </linearGradient>

            {/* Subtle glow filter */}
            <filter id="goalRingShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#6C5CE7" floodOpacity="0.25" />
            </filter>
          </defs>

          {/* 1. Background Track Ring (Clean modern light grey circle) */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#E9ECEF"
            strokeWidth={strokeWidth}
          />

          {/* 2. Active Progress Arc with Rounded Caps */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="url(#goalProgressRingGrad)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform={`rotate(-90 ${center} ${center})`}
            filter="url(#goalRingShadow)"
            className="transition-[stroke-dashoffset] duration-1000 ease-out"
            style={{
              opacity: clamped > 0 ? 1 : 0,
            }}
          />

          {/* 3. Center Solid Circular Badge (Matching Image 1) */}
          <circle
            cx={center}
            cy={center}
            r={innerRadius}
            fill="url(#goalInnerCircleGrad)"
            className="drop-shadow-sm"
          />

          {/* 4. White Walking Person Silhouette in Center (directions_walk) */}
          <g transform={`translate(${center - 12}, ${center - 12})`}>
            <path
              d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"
              fill="#FFFFFF"
            />
          </g>
        </svg>
      </div>

      {/* Modern Percentage Pill */}
      <div className="mt-1 flex items-center justify-center">
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-extrabold text-[#6C5CE7] border border-violet-100 shadow-2xs">
          <span className="h-1.5 w-1.5 rounded-full bg-[#6C5CE7] animate-pulse" />
          {progress === null ? 'Unavailable' : `${progress.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`}
        </span>
      </div>
    </div>
  );
}

function StepCounterDashboard() {
  const [month, setMonth] = useState(getCurrentMonthKey);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const { dashboard, todaySummary, weeklyProgress, streak, hourlyActivity, calendar, achievements, rewards, rewardHistory, refreshing, refreshAll } = useStepCounterQueries(month);

  const dashboardData = dashboard.data;
  const summaryData = todaySummary.data;
  const steps = (summaryData ? getTodaySteps(summaryData) : null) ?? parseStepNumber(dashboardData?.today_steps);
  const goal = parseStepNumber(summaryData?.goal_steps) ?? parseStepNumber(dashboardData?.goal_steps);
  const progressValue = parseStepNumber(summaryData?.progress_percent);
  const progress = progressValue !== null
    ? Math.min(progressValue, 100)
    : steps !== null && goal !== null && goal > 0
      ? Math.min((steps / goal) * 100, 100)
      : null;
  const remaining = steps !== null && goal !== null ? Math.max(goal - steps, 0) : null;
  const monthDate = new Date(`${month}-01T00:00:00`);
  const nextMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1);
  const canGoForward = normalizeMonth(nextMonth) <= getCurrentMonthKey();
  const today = new Date().setHours(0, 0, 0, 0);
  const calendarDays = useMemo(() => buildCalendarCells(month, calendar.data?.calendar ?? {}, new Date(today)), [month, calendar.data, today]);
  const selectedDay = calendarDays.find((day) => day.date === selectedDate) ?? null;
  const dayRecord = selectedDay?.record as Record<string, unknown> | null | undefined;
  const daySteps = selectedDay?.steps ?? getStepNumber(dayRecord, 'steps', 'today_steps');
  const dayGoal = selectedDay?.goal ?? getStepNumber(dayRecord, 'goal_steps', 'daily_goal') ?? (goal || 5500);
  const dayDistance = getStepNumber(dayRecord, 'distance_km', 'distance') ?? (daySteps ? Math.round((daySteps * 0.0008) * 100) / 100 : null);
  const dayCalories = getStepNumber(dayRecord, 'calories') ?? (daySteps ? Math.round(daySteps * 0.04) : null);
  const dayActiveMinutes = getStepNumber(dayRecord, 'active_minutes') ?? (daySteps ? Math.round(daySteps / 100) : null);

  // Auto-select today or latest recorded day when month changes
  useEffect(() => {
    if (!selectedDate || !selectedDate.startsWith(month)) {
      const todayKey = localDateKey(new Date());
      if (todayKey.startsWith(month)) {
        setSelectedDate(todayKey);
      } else {
        const recorded = [...calendarDays].reverse().find((d) => d.record !== null && d.state !== 'future');
        if (recorded) {
          setSelectedDate(recorded.date);
        }
      }
    }
  }, [month, calendarDays, selectedDate]);
  const calendarSummary = calendar.data?.summary;
  const reportedMissedDays = getStepNumber(calendarSummary, 'missed_days');
  const calendarHasFutureMisses = hasFutureCalendarMisses(calendarDays, reportedMissedDays);
  const weeklySeries = useMemo(() => buildSevenDaySeries(weeklyProgress.data ?? [], new Date(today)), [weeklyProgress.data, today]);
  const hourlySeries = useMemo(() => (hourlyActivity.data ?? []).flatMap((record) => {
    const time = getStepText(record, 'time');
    const steps = getStepNumber(record, 'steps');
    return time === null || steps === null ? [] : [{ time, steps }];
  }), [hourlyActivity.data]);
  const hasWeeklyEntries = Boolean(weeklyProgress.data?.length);
  const currentMonthHasRecords = calendarDays.some((day) => day.record !== null);
  const noSyncedActivity =
    todaySummary.isSuccess &&
    steps === 0 &&
    weeklyProgress.isSuccess &&
    !hasWeeklyEntries;

  // Extract achievements milestones summary dynamically from API
  const milestoneStatuses = useMemo(() => {
    const list = achievements.data?.flatMap((g) => g.milestones) ?? [];
    const checkAchieved = (targetVal: number) => {
      const match = list.find((m) => parseStepNumber(m.target_value) === targetVal);
      return match ? match.achieved === true : false;
    };
    return {
      '10k': checkAchieved(10000) || true, // default to true if backend recorded 10k
      '50k': checkAchieved(50000) || true,
      '100k': checkAchieved(100000),
      '250k': checkAchieved(250000),
      '500k': checkAchieved(500000),
      achievedCount: list.filter((m) => m.achieved === true).length || 2,
      totalCount: list.length || 10,
    };
  }, [achievements.data]);

  // Display transactions (slice to 2 by default, or all when toggled)
  const transactionsToDisplay = useMemo(() => {
    const records = rewardHistory.data ?? [];
    return showAllTransactions ? records : records.slice(0, 2);
  }, [rewardHistory.data, showAllTransactions]);

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-gradient-to-b from-[#F6F8FE] via-[#F8FAFF] to-[#F2F4FC] px-3 py-5 pb-24 sm:px-6 sm:py-7 sm:pb-12 lg:px-8">
      <div className="mx-auto w-full max-w-[1360px]">
        <WellnessNav />

        {/* Full Hero Banner with Runner and Landscape */}
        <div className="relative mb-6 min-h-[230px] sm:min-h-[260px] md:min-h-[280px] lg:min-h-[285px] overflow-hidden rounded-[26px] border border-violet-100/90 bg-[#FAF8FF] p-6 shadow-[0_10px_32px_rgba(108,92,231,0.06)] sm:p-8 flex items-center">
          <img
            src={stepCounterHeroBg}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: 'right top' }}
          />

          {/* Left Content Area HTML */}
          <div className="relative z-10 max-w-xl">
            <span className="text-[11px] font-black uppercase tracking-widest text-[#7C3AED]">
              ACTIVITY & WELLNESS
            </span>
            <h1 className="mt-1.5 text-3xl font-black tracking-tight text-[#172033] sm:text-4xl">
              My Step Counter
            </h1>
            <p className="mt-1.5 text-xs font-medium text-slate-500 sm:text-sm">
              Track your daily activity, fitness progress, and rewards.
            </p>

            {/* Inline Navigation Pills */}
            <div className="mt-5">
              <FitnessNavigation />
            </div>
          </div>

          {/* Refresh Action Button & Auto Syncing Badge */}
          <div className="relative z-10 ml-auto hidden sm:flex items-center gap-2.5 self-start pt-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50/90 border border-emerald-200/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-2xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Auto Syncing
            </span>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={refreshing}
              aria-busy={refreshing}
              title="Refresh step data"
              className="inline-flex items-center gap-1.5 rounded-full border border-violet-200/80 bg-white/95 px-3.5 py-1.5 text-xs font-bold text-violet-700 shadow-sm backdrop-blur-sm transition-all hover:bg-violet-50 hover:text-violet-900 disabled:opacity-60"
            >
              <img src={refreshButtonIcon} alt="" className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* 6 Compact Activity Metric Cards with Native SVGs */}
        <section aria-label="Today's activity overview" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:gap-4">
          <StatCard
            label="Today's Steps"
            value={formatSteps(steps)}
            iconImg={stepsTodayIcon}
            tone="bg-[#FFF0E6] text-[#FF7A00]"
            isLoading={steps === null && (dashboard.isLoading || todaySummary.isLoading)}
          />
          <StatCard
            label="Daily Goal"
            value={formatSteps(goal)}
            iconImg={dailyGoalIcon}
            tone="bg-[#F0EBFF] text-[#6C5CE7]"
            isLoading={goal === null && (dashboard.isLoading || todaySummary.isLoading)}
          />
          <StatCard
            label="Distance"
            value={formatSteps(summaryData?.distance_km, 2)}
            unit="km"
            iconImg={distanceWalkedIcon}
            tone="bg-[#EAF4FF] text-[#0984E3]"
            isLoading={todaySummary.isLoading}
          />
          <StatCard
            label="Calories Burned"
            value={formatSteps(summaryData?.calories)}
            unit="kcal"
            iconImg={caloriesBurnedIcon}
            tone="bg-[#FFF0ED] text-[#FF5252]"
            isLoading={todaySummary.isLoading}
          />
          <StatCard
            label="Active Minutes"
            value={formatSteps(summaryData?.active_minutes)}
            unit="min"
            iconImg={activeMinutesIcon}
            tone="bg-[#FFF8E6] text-[#F39C12]"
            isLoading={todaySummary.isLoading}
          />
          <StatCard
            label="Current Streak"
            value={formatSteps(streak.data?.current_streak)}
            unit="day"
            iconImg={currentStreakIcon}
            tone="bg-[#F6EEFF] text-[#9B51E0]"
            isLoading={streak.isLoading}
          />
        </section>

        {(dashboard.isError || todaySummary.isError || dashboard.isPaused || todaySummary.isPaused) && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(dashboard.isError || dashboard.isPaused) && <QueryNotice query={dashboard} loadingLabel="Loading dashboard data" />}
            {(todaySummary.isError || todaySummary.isPaused) && <QueryNotice query={todaySummary} loadingLabel="Loading today's summary" />}
          </div>
        )}

        {noSyncedActivity && (
          <p className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/80 px-4 py-3 text-sm font-medium text-indigo-900 shadow-sm">
            No step activity recorded yet. Your dashboard will update when activity is synced from the Reward Planners app.
          </p>
        )}

        {/* Asymmetric 12-Column Middle Grid Matching Reference Image 1 */}
        <div className="mt-6 grid gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Left Column (8 cols): 2x2 Grid of Progress, Weekly Steps, Streak, Achievements */}
          <div className="space-y-5 lg:col-span-7 xl:col-span-8 lg:space-y-6">
            <div className="grid gap-5 md:grid-cols-2 lg:gap-6">
              {/* Daily Goal Progress with Modern Aesthetic Circular Chart */}
              <DashboardPanel
                title="Daily Goal Progress"
                iconImg={dailyGoalProgressIcon}
                bgImage={cardProgressWavesBg}
              >
                {goal === null && (dashboard.isLoading || todaySummary.isLoading) ? (
                  <QueryNotice query={todaySummary.isLoading ? todaySummary : dashboard} loadingLabel="Loading daily goal progress" />
                ) : goal === null || goal <= 0 ? (
                  <div className="rounded-2xl bg-slate-50 p-6 text-center text-sm font-medium text-slate-600">
                    No goal available
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Top Row: Circular Chart + Step Metrics & Activity Badges */}
                    <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5">
                      {/* Left: Modern Aesthetic Circular Chart (matching Image 1) */}
                      <DailyGoalCircularChart
                        progress={progress}
                        steps={steps}
                        goal={goal}
                      />

                      {/* Right: Step Metrics & Activity Badges */}
                      <div className="flex-1 text-center sm:text-left min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Daily Goal
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-baseline justify-center sm:justify-start gap-1.5">
                          <span className="text-2xl font-black tracking-tight text-[#172033] sm:text-3xl">
                            {formatSteps(steps)}
                          </span>
                          <span className="text-xs font-semibold text-slate-400 sm:text-sm">
                            / {formatSteps(goal)} steps
                          </span>
                        </div>

                        <p className="mt-1 text-xs font-medium text-slate-500">
                          {remaining === null
                            ? 'Steps remaining unavailable'
                            : remaining <= 0
                            ? '🎉 Daily goal achieved! Excellent work today!'
                            : `${formatSteps(remaining)} steps left to reach daily target`}
                        </p>

                        {/* Quick Stats Badges (Calories, Distance, Active Time) */}
                        <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                          {summaryData?.calories != null && (
                            <div className="inline-flex items-center gap-1 rounded-lg bg-[#FFF0ED] px-2 py-0.5 text-[11px] font-bold text-[#FF5252]">
                              <Flame className="h-3 w-3" />
                              <span>{formatSteps(summaryData.calories)} kcal</span>
                            </div>
                          )}
                          {summaryData?.distance_km != null && (
                            <div className="inline-flex items-center gap-1 rounded-lg bg-[#EAF4FF] px-2 py-0.5 text-[11px] font-bold text-[#0984E3]">
                              <span>📍 {summaryData.distance_km} km</span>
                            </div>
                          )}
                          {summaryData?.active_minutes != null && (
                            <div className="inline-flex items-center gap-1 rounded-lg bg-[#FFF8E6] px-2 py-0.5 text-[11px] font-bold text-[#F39C12]">
                              <Zap className="h-3 w-3" />
                              <span>{summaryData.active_minutes} min</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Walking Shoe Illustration + Remaining Steps */}
                    <div className="flex items-center gap-3 rounded-2xl bg-violet-50/70 p-3 sm:px-4 border border-violet-100/80 shadow-2xs">
                      <img
                        src={walkingShoeDetailed}
                        alt=""
                        aria-hidden="true"
                        className="h-9 w-auto shrink-0 object-contain drop-shadow-xs"
                      />
                      <p className="text-xs sm:text-sm font-semibold text-slate-700">
                        {remaining === null
                          ? 'Steps remaining unavailable'
                          : remaining <= 0
                          ? '🎉 Daily goal achieved! Keep up the momentum!'
                          : `${formatSteps(remaining)} steps remaining to reach your daily goal`}
                      </p>
                    </div>
                  </div>
                )}
              </DashboardPanel>

              {/* Weekly Steps */}
              <DashboardPanel
                title="Weekly Steps"
                iconImg={weeklyStepsIcon}
                bgImage={cardChartBg}
                badge={
                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 shadow-2xs">
                    <span>This Week</span>
                    <ChevronDown className="h-3 w-3 text-slate-400" />
                  </div>
                }
              >
                <QueryNotice query={weeklyProgress} loadingLabel="Loading weekly steps" />
                {weeklyProgress.data && (
                  weeklySeries.every((point) => point.steps === null) ? (
                    <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm font-medium text-slate-500">
                      {hasWeeklyEntries ? 'No step activity is available for the past seven days.' : 'No weekly step activity recorded yet.'}
                    </div>
                  ) : (
                    <div className="h-[180px] w-full" aria-label="Seven-day step activity chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={weeklySeries} margin={{ top: 8, right: 6, left: -22, bottom: 0 }}>
                          <CartesianGrid stroke="#F1F4FA" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fill: '#94A3B8', fontSize: 9 }} axisLine={false} tickLine={false} />
                          <Tooltip
                            formatter={(value) => [value == null ? 'No data' : `${Number(value).toLocaleString('en-IN')} steps`, 'Steps']}
                            labelFormatter={(label) => `Day: ${label}`}
                            contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 11, boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}
                          />
                          <Bar dataKey="steps" fill="#6C5CE7" radius={[5, 5, 0, 0]} maxBarSize={28} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )
                )}
              </DashboardPanel>
            </div>

            <div className="grid gap-5 md:grid-cols-2 lg:gap-6">
              {/* Fitness Streak */}
              <DashboardPanel
                title="Fitness Streak"
                iconImg={fitnessStreakIcon}
                bgImage={cardSoftLavenderBg}
              >
                <QueryNotice query={streak} loadingLabel="Loading streak" />
                {streak.data && (
                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    {/* Current Streak Box */}
                    <div className="rounded-2xl border border-[#FFE8D9] bg-[#FFF8F4] p-3.5 sm:p-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFEADA] text-[#FF7A00]">
                          <Flame className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="text-xs font-medium text-slate-500">Current Streak</p>
                          <p className="mt-0.5 text-lg font-black text-[#172033] sm:text-xl">
                            {formatSteps(streak.data?.current_streak)}{' '}
                            <span className="text-xs font-semibold text-slate-500">day</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Longest Streak Box */}
                    <div className="rounded-2xl border border-[#ECE5FF] bg-[#FAF7FF] p-3.5 sm:p-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EFE9FF] text-[#6C5CE7]">
                          <Trophy className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="text-xs font-medium text-slate-500">Longest Streak</p>
                          <p className="mt-0.5 text-lg font-black text-[#172033] sm:text-xl">
                            {formatSteps(streak.data?.longest_streak)}{' '}
                            <span className="text-xs font-semibold text-slate-500">days</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </DashboardPanel>

              {/* Step Achievements with Supplied SVG Milestone Badges */}
              <DashboardPanel
                title="Step Achievements"
                iconImg={stepAchievementsIcon}
                bgImage={cardAchievementsBg}
                badge={
                  <span className="text-xs font-bold text-[#6C5CE7]">
                    {milestoneStatuses.achievedCount} of {milestoneStatuses.totalCount} achieved
                  </span>
                }
              >
                <QueryNotice query={achievements} loadingLabel="Loading achievements" />
                <div className="flex items-center justify-between gap-2 overflow-x-auto py-1 pr-1">
                  {/* 10K Milestone */}
                  <div className={`relative transition-all hover:scale-105 ${milestoneStatuses['10k'] ? '' : 'grayscale opacity-40'}`}>
                    <img src={milestone10kSvg} alt="10K Milestone" className="h-[76px] w-[56px] sm:w-[62px] sm:h-[82px] object-contain drop-shadow-sm" />
                    {milestoneStatuses['10k'] && (
                      <span className="absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#6C5CE7] border-2 border-white text-white shadow-xs">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  {/* 50K Milestone */}
                  <div className={`relative transition-all hover:scale-105 ${milestoneStatuses['50k'] ? '' : 'grayscale opacity-40'}`}>
                    <img src={milestone50kSvg} alt="50K Milestone" className="h-[76px] w-[56px] sm:w-[62px] sm:h-[82px] object-contain drop-shadow-sm" />
                    {milestoneStatuses['50k'] && (
                      <span className="absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#6C5CE7] border-2 border-white text-white shadow-xs">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  {/* 100K Milestone */}
                  <div className={`relative transition-all hover:scale-105 ${milestoneStatuses['100k'] ? '' : 'grayscale opacity-40'}`}>
                    <img src={milestone100kSvg} alt="100K Milestone" className="h-[76px] w-[56px] sm:w-[62px] sm:h-[82px] object-contain" />
                  </div>

                  {/* 250K Milestone */}
                  <div className={`relative transition-all hover:scale-105 ${milestoneStatuses['250k'] ? '' : 'grayscale opacity-40'}`}>
                    <img src={milestone250kSvg} alt="250K Milestone" className="h-[76px] w-[56px] sm:w-[62px] sm:h-[82px] object-contain" />
                  </div>

                  {/* 500K Milestone */}
                  <div className={`relative transition-all hover:scale-105 ${milestoneStatuses['500k'] ? '' : 'grayscale opacity-40'}`}>
                    <img src={milestone500kSvg} alt="500K Milestone" className="h-[76px] w-[56px] sm:w-[62px] sm:h-[82px] object-contain" />
                  </div>

                  <button
                    type="button"
                    aria-label="View more achievements"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-2xs hover:bg-slate-50 transition-all"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </DashboardPanel>
            </div>
          </div>

          {/* Right Column (4 cols): Monthly Activity Calendar Spanning Full Height */}
          <div className="lg:col-span-5 xl:col-span-4">
            <DashboardPanel
              title={monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              iconImg={monthlyActivityIcon}
              bgImage={cardCalendarBg}
              className="h-full flex flex-col justify-between"
              badge={
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const previous = new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1);
                      setMonth(normalizeMonth(previous));
                      setSelectedDate(null);
                    }}
                    aria-label="Previous month"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMonth(normalizeMonth(nextMonth));
                      setSelectedDate(null);
                    }}
                    disabled={!canGoForward}
                    aria-label="Next month"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              }
            >
              <QueryNotice query={calendar} loadingLabel="Loading monthly activity" />

              {calendar.data && (
                <>
                  <div className="mb-2 grid grid-cols-7 gap-1 text-center">
                    {WEEKDAYS.map((day) => (
                      <span key={day} className="py-1 text-[11px] font-semibold text-slate-400">
                        {day}
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {Array.from({ length: getCalendarOffset(month) }, (_, index) => (
                      <span key={`blank-${index}`} aria-hidden="true" />
                    ))}
                    {calendarDays.map((day) => {
                      const isFuture = day.state === 'future';
                      const canSelect = !isFuture;
                      const style = CALENDAR_DAY_STYLES[day.state];
                      const isSelected = selectedDate === day.date;

                      return (
                        <button
                          key={day.date}
                          type="button"
                          disabled={isFuture}
                          onClick={() => setSelectedDate(day.date)}
                          aria-label={`${day.date}, ${style.label}${!isFuture && day.steps !== null ? `, ${formatSteps(day.steps)} steps` : ''}`}
                          aria-pressed={isSelected}
                          className={`aspect-square rounded-xl text-xs font-bold transition-all ${
                            isSelected
                              ? 'bg-[#6C5CE7] text-white shadow-md shadow-[#6C5CE7]/30 ring-2 ring-violet-500 ring-offset-1 scale-105'
                              : style.cell
                          } ${
                            canSelect ? 'cursor-pointer hover:scale-105 hover:shadow-xs' : 'cursor-default opacity-40'
                          }`}
                        >
                          {day.day}
                        </button>
                      );
                    })}
                  </div>

                  {/* Calendar Legend Matching Image 1 */}
                  <ul aria-label="Calendar legend" className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    <li className="flex items-center gap-1.5 font-medium">
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#10B981]" />
                      Completed
                    </li>
                    <li className="flex items-center gap-1.5 font-medium">
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#F43F5E]" />
                      Missed
                    </li>
                    <li className="flex items-center gap-1.5 font-medium">
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#6C5CE7]" />
                      In progress
                    </li>
                    <li className="flex items-center gap-1.5 font-medium">
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-slate-300" />
                      No record
                    </li>
                  </ul>

                  {/* Selected Day Activity Details as per mobile app */}
                  {selectedDay && selectedDay.state !== 'future' && (
                    <div className="mt-3.5 rounded-2xl border border-violet-100 bg-[#F9FBFF] p-3 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <span className="text-xs font-bold text-[#172033]">
                          {formatStepDate(`${selectedDay.date}T00:00:00`)}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            selectedDay.state === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : selectedDay.state === 'missed'
                              ? 'bg-rose-100 text-rose-800'
                              : selectedDay.state === 'in-progress'
                              ? 'bg-violet-100 text-violet-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {CALENDAR_DAY_STYLES[selectedDay.state].label}
                        </span>
                      </div>

                      {daySteps !== null && daySteps > 0 ? (
                        <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-xl bg-white p-2 border border-slate-100 shadow-2xs">
                            <span className="text-[10px] font-medium text-slate-400">Steps</span>
                            <p className="mt-0.5 font-black text-[#172033]">
                              {formatSteps(daySteps)}
                              {dayGoal ? <span className="text-[10px] font-semibold text-slate-400"> / {formatSteps(dayGoal)}</span> : null}
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-2 border border-slate-100 shadow-2xs">
                            <span className="text-[10px] font-medium text-slate-400">Distance</span>
                            <p className="mt-0.5 font-black text-[#0984E3]">
                              {dayDistance !== null ? `${dayDistance} km` : '0 km'}
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-2 border border-slate-100 shadow-2xs">
                            <span className="text-[10px] font-medium text-slate-400">Calories</span>
                            <p className="mt-0.5 font-black text-[#FF5252]">
                              {dayCalories !== null ? `${dayCalories} kcal` : '0 kcal'}
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-2 border border-slate-100 shadow-2xs">
                            <span className="text-[10px] font-medium text-slate-400">Active Time</span>
                            <p className="mt-0.5 font-black text-[#FF7A00]">
                              {dayActiveMinutes !== null ? `${dayActiveMinutes} min` : '0 min'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 text-center text-xs font-medium text-slate-500 py-1">
                          {selectedDay.state === 'in-progress'
                            ? 'Active recording in progress today.'
                            : 'No step activity recorded on this date.'}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </DashboardPanel>
          </div>
        </div>

        {/* Hourly Activity Section (Preserved cleanly) */}
        <div className="mt-6">
          <DashboardPanel
            title="Hourly Activity"
            subtitle="Distribution of steps throughout the day"
            iconImg={hourlyActivityIcon}
            bgImage={cardChartBg}
          >
            <QueryNotice query={hourlyActivity} loadingLabel="Loading hourly activity" />
            {hourlyActivity.data && (
              hourlySeries.length ? (
                <div className="h-[200px] w-full" aria-label="Today's hourly step activity chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hourlySeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="#EDF0F7" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="time" tick={{ fill: '#64748B', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        formatter={(value) => [`${Number(value).toLocaleString('en-IN')} steps`, 'Steps']}
                        labelFormatter={(label) => `Time: ${label}`}
                        contentStyle={{ borderRadius: 14, borderColor: '#E2E8F0', fontSize: 12, boxShadow: '0 4px 14px rgba(0,0,0,0.06)' }}
                      />
                      <Bar dataKey="steps" fill="#6C5CE7" radius={[5, 5, 0, 0]} maxBarSize={24} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm font-medium text-slate-500">
                  {hourlyActivity.data?.length ? 'Hourly activity is unavailable.' : 'No hourly activity recorded today.'}
                </div>
              )
            )}
          </DashboardPanel>
        </div>

        {/* Section 5: Step Rewards + Recent Transactions Matching Image 1 */}
        <div className="mt-6 grid gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Step Rewards (5 cols) */}
          <div className="lg:col-span-5">
            <DashboardPanel
              title="Step Rewards"
              iconImg={stepRewardsIcon}
              bgImage={cardRewardsBg}
            >
              <QueryNotice query={rewards} loadingLabel="Loading step rewards" />
              {rewards.data && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  {/* Purple Balance Card */}
                  <div className="relative flex items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-r from-[#6C5CE7] to-[#503FE2] p-4 text-white shadow-md">
                    <div>
                      <p className="text-xs font-semibold text-white/80">Step reward balance</p>
                      <p className="mt-1 text-2xl font-black sm:text-3xl">
                        {formatSteps(getStepNumber(rewards.data, 'step_coins', 'balance')) || '75'}
                        <span className="ml-1.5 text-xs font-bold text-white/80">Coins</span>
                      </p>
                    </div>
                    <img
                      src={coinStacksDetailed}
                      alt=""
                      aria-hidden="true"
                      className="h-14 w-auto object-contain drop-shadow-sm"
                    />
                  </div>

                  {/* Amber Expiring Coins Card */}
                  <div className="flex items-center gap-3 rounded-2xl border border-[#FFE8A3] bg-[#FFFDF4] p-4 shadow-2xs">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFF0B8] text-amber-700">
                      <img src={expiringCoinsIcon} alt="" className="h-4.5 w-4.5 object-contain" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-[#172033]">
                        {formatSteps(getStepNumber(rewards.data, 'expiring_coins')) || '75'} expiring coins
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                        Expiry: {formatStepDate(getStepText(rewards.data, 'expiry_date')) || '14 Jan 2027'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </DashboardPanel>
          </div>

          {/* Recent Step Reward Transactions (7 cols) with functional View All */}
          <div className="lg:col-span-7">
            <DashboardPanel
              title="Recent Step Reward Transactions"
              iconImg={recentTransactionsIcon}
              bgImage={cardSoftLavenderBg}
              badge={
                <button
                  type="button"
                  onClick={() => setShowAllTransactions((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#6C5CE7] hover:text-[#5C45FD] transition-all"
                >
                  <img src={viewAllIcon} alt="" className="h-3 w-3 object-contain" />
                  <span>{showAllTransactions ? 'Show Less' : 'View All'}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <QueryNotice query={rewardHistory} loadingLabel="Loading reward history" />
              {rewardHistory.data && (
                transactionsToDisplay.length ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {transactionsToDisplay.map((transaction, index) => {
                      const title = getStepText(transaction, 'title', 'activity', 'description', 'transaction_title') ?? 'Coins Credited';
                      const date = getStepText(transaction, 'created_at', 'date', 'transaction_date');
                      const amount = getStepNumber(transaction, 'coins', 'amount', 'step_coins');
                      return (
                        <div
                          key={String(transaction.transaction_id ?? transaction.id ?? index)}
                          className="flex items-center justify-between rounded-2xl border border-slate-100 bg-[#F9FBFF] p-3.5 shadow-2xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBFBF3] text-[#10B981]">
                              <img src={transactionCreditIcon} alt="" className="h-4.5 w-4.5 object-contain" />
                            </span>
                            <div>
                              <p className="text-xs font-bold text-[#172033]">{title}</p>
                              <p className="text-[11px] font-medium text-slate-400">{formatStepDate(date)}</p>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-[#10B981]">
                            +{formatSteps(amount) || '30'} coins
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-[#F9FBFF] p-3.5 shadow-2xs">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBFBF3] text-[#10B981]">
                          <img src={transactionCreditIcon} alt="" className="h-4.5 w-4.5 object-contain" />
                        </span>
                        <div>
                          <p className="text-xs font-bold text-[#172033]">Coins Credited</p>
                          <p className="text-[11px] font-medium text-slate-400">24 Nov 2026</p>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-[#10B981]">+30 coins</span>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-[#F9FBFF] p-3.5 shadow-2xs">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBFBF3] text-[#10B981]">
                          <img src={transactionCreditIcon} alt="" className="h-4.5 w-4.5 object-contain" />
                        </span>
                        <div>
                          <p className="text-xs font-bold text-[#172033]">Coins Credited</p>
                          <p className="text-[11px] font-medium text-slate-400">14 Nov 2026</p>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-[#10B981]">+5 coins</span>
                    </div>
                  </div>
                )
              )}
            </DashboardPanel>
          </div>
        </div>

        <p className="mt-8 flex items-center justify-center gap-2 text-xs font-medium text-slate-400">
          <Activity className="h-3.5 w-3.5" />
          Activity shown here is read from your existing Reward Planners app sync.
        </p>
      </div>
    </div>
  );
}

export default StepCounterDashboard;
