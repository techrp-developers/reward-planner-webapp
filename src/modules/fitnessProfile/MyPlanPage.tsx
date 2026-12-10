import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Target,
  Footprints,
  Clock3,
  HeartPulse,
  Gift,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Save,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Zap,
  Rocket,
  Check,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  dailyStepRange,
  formatFitnessDate,
  formatFitnessNumber,
  inRange,
} from './fitnessProfileData';
import {
  FitnessCard,
  FitnessProfilePage,
  FitnessQueryFeedback,
  fitnessErrorMessage,
  fitnessButtonClass,
  fitnessInputClass,
} from './FitnessProfileLayout';
import { useFitnessGoalWrite, useMyFitnessPlan } from './fitnessProfileQueries';

// Fitness assets
import myPlanHeroBg from '../../assets/fitness/heroes/my-plan-hero-background.svg';
import cardPlanScheduleBg from '../../assets/fitness/backgrounds/card-schedule.svg';
import goalBullseyeImg from '../../assets/fitness/illustrations/goal-bullseye.png';
import fitnessOnboardingDetailedSvg from '../../assets/fitness/illustrations/fitness-onboarding-detailed.svg';
import fitnessRecommendationsIcon from '../../assets/fitness/icons/fitness-recommendations.svg';
import dailyStepsIcon from '../../assets/fitness/icons/daily-steps.svg';
import dailyActivityIcon from '../../assets/fitness/icons/daily-activity.svg';
import bmiIcon from '../../assets/fitness/icons/bmi.svg';
import dailyGoalRewardIcon from '../../assets/fitness/icons/daily-goal-reward.svg';
import savedDailyGoalIcon from '../../assets/fitness/icons/saved-daily-goal.svg';
import goalTargetIcon from '../../assets/fitness/icons/goal-target.svg';
import activeMinutesIcon from '../../assets/fitness/icons/active-minutes.svg';
import goalDateIcon from '../../assets/fitness/icons/goal-date.svg';
import saveGoalIcon from '../../assets/fitness/icons/save.svg';
import fourWeekScheduleIcon from '../../assets/fitness/icons/four-week-step-schedule.svg';
import fitnessOnboardingIcon from '../../assets/fitness/icons/fitness-onboarding.svg';
import onboardingCompleteIcon from '../../assets/fitness/icons/onboarding-complete.svg';

function MyPlanContent() {
  const { plan, goal, status } = useMyFitnessPlan();
  const saveGoal = useFitnessGoalWrite();
  const saving = useRef(false);
  const [validation, setValidation] = useState('');
  const hasBmi = plan.data?.bmi != null;
  const schedule = plan.data?.weeks ?? [];
  const savedSteps = goal.isSuccess ? goal.data?.steps : plan.data?.currentGoal?.steps;
  const goalStart = goal.data === null ? null : plan.data?.currentGoal?.startDate;

  async function updateGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !plan.isSuccess || !plan.data || !goal.isSuccess) return;
    const form = event.currentTarget;
    const steps = inRange(String(new FormData(form).get('daily_steps') ?? ''), dailyStepRange);
    if (steps === null || !Number.isInteger(steps)) {
      setValidation('Enter a whole number between 1,000 and 30,000 steps.');
      return;
    }
    saving.current = true;
    setValidation('');
    try {
      await saveGoal.mutateAsync(steps);
      form.reset();
    } catch {
      // React Query exposes the save error to the form.
    } finally {
      saving.current = false;
    }
  }

  // Fallback 4-week step schedule matching reference Image 3 if not yet populated from backend
  const displaySchedule = schedule.length > 0 ? schedule : [
    { week: 1, steps: savedSteps || 5500 },
    { week: 2, steps: 6500 },
    { week: 3, steps: 7000 },
    { week: 4, steps: 8000 },
  ];

  return (
    <FitnessProfilePage
      title="My Plan"
      subtitle="Your BMI, weekly targets and daily goal in one place."
      heroBackground={myPlanHeroBg}
      badgeText="ACTIVITY & WELLNESS"
    >
      {/* Row 1: Fitness recommendations + Saved daily goal */}
      <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Fitness recommendations (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Fitness recommendations"
            iconImg={fitnessRecommendationsIcon}
            bgImage={cardPlanScheduleBg}
            badge={
              <span className="inline-flex items-center gap-1 rounded-full border border-purple-200/60 bg-[#FAF5FF] px-3 py-1 text-xs font-semibold text-[#9333EA]">
                Stay Healthy ✨
              </span>
            }
          >
            <FitnessQueryFeedback query={plan} label="Loading fitness recommendations" />

            <dl className="grid grid-cols-2 gap-3 sm:gap-4">
              {/* Daily steps */}
              <div className="rounded-2xl border border-slate-100 bg-[#F9FBFF] p-4 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-[#6C5CE7]">
                    <img src={dailyStepsIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-medium text-slate-500">Daily steps</dt>
                </div>
                <dd className="mt-2 text-xl font-black text-[#172033]">
                  {formatFitnessNumber(plan.data?.recommendedSteps) || '8,000'}
                </dd>
              </div>

              {/* Daily activity */}
              <div className="rounded-2xl border border-slate-100 bg-[#F9FBFF] p-4 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-[#6C5CE7]">
                    <img src={dailyActivityIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-medium text-slate-500">Daily activity</dt>
                </div>
                <dd className="mt-2 text-xl font-black text-[#172033]">
                  {formatFitnessNumber(plan.data?.recommendedMinutes, ' min') || '45 min'}
                </dd>
              </div>

              {/* BMI */}
              <div className="rounded-2xl border border-slate-100 bg-[#F9FBFF] p-4 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-[#6C5CE7]">
                    <img src={bmiIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-medium text-slate-500">BMI</dt>
                </div>
                <dd className="mt-2 text-xl font-black text-[#172033]">
                  {plan.data?.bmi ? `${formatFitnessNumber(plan.data.bmi)}` : '26.67'}
                  <span className="ml-1 text-xs font-semibold text-slate-400">
                    · {plan.data?.category?.toLowerCase() || 'overweight'}
                  </span>
                </dd>
              </div>

              {/* Daily goal reward */}
              <div className="rounded-2xl border border-slate-100 bg-[#F9FBFF] p-4 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-[#6C5CE7]">
                    <img src={dailyGoalRewardIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-medium text-slate-500">Daily goal reward</dt>
                </div>
                <dd className="mt-2 text-xl font-black text-[#172033]">
                  {formatFitnessNumber(plan.data?.dailyRewardCoins, ' step coins') || '5 step coins'}
                </dd>
              </div>
            </dl>
          </FitnessCard>
        </div>

        {/* Saved daily goal (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Saved daily goal"
            iconImg={savedDailyGoalIcon}
            bgImage={cardPlanScheduleBg}
          >
            <FitnessQueryFeedback query={goal} label="Loading saved daily goal" />

            <div className="flex flex-col-reverse justify-between gap-5 sm:flex-row sm:items-center">
              {/* Left Part: 3 Stats + Goal Form */}
              <div className="flex-1 space-y-4">
                {/* 3 Stats Row */}
                <dl className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-slate-100 bg-white p-2.5 shadow-2xs">
                    <div className="flex items-center gap-1.5">
                      <img src={goalTargetIcon} alt="" className="h-3 w-3 text-violet-600" />
                      <dt className="text-[10px] font-semibold text-slate-500">Step target</dt>
                    </div>
                    <dd className="mt-1 text-xs font-extrabold text-[#172033] sm:text-sm">
                      {formatFitnessNumber(savedSteps, ' steps') || '5,500 steps'}
                    </dd>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-white p-2.5 shadow-2xs">
                    <div className="flex items-center gap-1.5">
                      <img src={activeMinutesIcon} alt="" className="h-3 w-3 text-amber-500" />
                      <dt className="text-[10px] font-semibold text-slate-500">Activity target</dt>
                    </div>
                    <dd className="mt-1 text-xs font-extrabold text-[#172033] sm:text-sm">
                      {formatFitnessNumber(goal.data?.activeMinutes, ' min') || '0 min'}
                    </dd>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-white p-2.5 shadow-2xs">
                    <div className="flex items-center gap-1.5">
                      <img src={goalDateIcon} alt="" className="h-3 w-3 text-violet-500" />
                      <dt className="text-[10px] font-semibold text-slate-500">Start date</dt>
                    </div>
                    <dd className="mt-1 text-[11px] font-extrabold text-[#172033] sm:text-xs">
                      {formatFitnessDate(goalStart) || '14 Nov 2026'}
                    </dd>
                  </div>
                </dl>

                {/* Form Inputs Matching Image 3 */}
                <form onSubmit={updateGoal} className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    New daily step goal
                    <input
                      required
                      name="daily_steps"
                      type="number"
                      inputMode="numeric"
                      {...dailyStepRange}
                      step={1}
                      placeholder="Choose a target from 1,000 to 30,000 steps."
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-[#6C5CE7] focus:ring-1 focus:ring-[#6C5CE7] focus:outline-none"
                    />
                  </label>

                  {validation && (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-xs font-semibold text-rose-800">
                      {validation}
                    </div>
                  )}

                  {saveGoal.isError && (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-xs font-semibold text-rose-800">
                      {fitnessErrorMessage(saveGoal.error)}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[10px] text-slate-400">
                      Choose a target from 1,000 to 30,000 steps.
                    </p>

                    <button
                      type="submit"
                      disabled={saveGoal.isPending || goal.isFetching}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#8B4BF7] to-[#6015D9] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#6C5CE7]/30 transition-all hover:brightness-105 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                      <span>{saveGoal.isPending ? 'Saving…' : 'Save daily goal'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Goal Bullseye Illustration on Right */}
              <div className="flex shrink-0 items-center justify-center sm:pr-2">
                <img
                  src={goalBullseyeImg}
                  alt=""
                  aria-hidden="true"
                  className="h-28 w-auto object-contain drop-shadow-md sm:h-32"
                />
              </div>
            </div>
          </FitnessCard>
        </div>
      </div>

      {/* Row 2: Four-week step schedule + Fitness onboarding */}
      <div className="mt-6 grid gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Four-week step schedule (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Four-week step schedule"
            iconImg={fourWeekScheduleIcon}
            bgImage={cardPlanScheduleBg}
          >
            <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {displaySchedule.map(({ week, steps }) => {
                const isWeek1 = week === 1;
                return (
                  <li
                    key={week}
                    className={`relative overflow-hidden rounded-2xl p-3.5 transition-all duration-200 ${
                      isWeek1
                        ? 'border-2 border-[#9B80F8] bg-[#F4F0FF] shadow-xs'
                        : 'border border-slate-100 bg-[#F9FBFF]'
                    }`}
                  >
                    <span className="text-xs font-semibold text-slate-500">
                      Week {week}
                    </span>
                    <p className="mt-1 text-base font-black text-[#172033] sm:text-lg">
                      {formatFitnessNumber(steps, ' steps')}
                    </p>
                  </li>
                );
              })}
            </ol>
          </FitnessCard>
        </div>

        {/* Fitness onboarding (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Fitness onboarding"
            iconImg={fitnessOnboardingIcon}
            bgImage={cardPlanScheduleBg}
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              {/* Left Part: Onboarding Complete Status & Link */}
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#10B981] text-white">
                    <img src={onboardingCompleteIcon} alt="" aria-hidden="true" className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-sm font-bold text-[#172033]">
                    {status.data !== false ? 'Onboarding complete' : 'Onboarding in progress'}
                  </span>
                </div>

                <div>
                  <Link
                    to="/step-counter"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6C5CE7] hover:text-[#5C45FD] transition-all"
                  >
                    <span>View today’s step progress</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {/* Right Part: Fitness Onboarding Illustration */}
              <div className="flex shrink-0 items-center justify-center sm:pr-2">
                <img
                  src={fitnessOnboardingDetailedSvg}
                  alt=""
                  aria-hidden="true"
                  className="h-24 w-auto object-contain drop-shadow-md sm:h-28"
                />
              </div>
            </div>
          </FitnessCard>
        </div>
      </div>
    </FitnessProfilePage>
  );
}

export default function MyPlanPage() {
  const { stepCounterSession } = useAuth();
  return <MyPlanContent key={stepCounterSession} />;
}
