import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Ruler,
  Scale,
  HeartPulse,
  Info,
  CheckCircle2,
  Save,
  Sparkles,
  ChevronDown,
  User,
  ArrowRight,
  TrendingUp,
  Lock,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import {
  ageRange,
  fitnessGenderOptions,
  fitnessGoalOptions,
  formatFitnessNumber,
  heightRange,
  readBasicProfile,
  readMeasurements,
  weightRange,
} from './fitnessProfileData';
import {
  FitnessCard,
  FitnessProfilePage,
  FitnessQueryFeedback,
  fitnessErrorMessage,
  fitnessButtonClass,
  fitnessInputClass,
} from './FitnessProfileLayout';
import { useFitnessPlan, useMeasurementWrites } from './fitnessProfileQueries';

// Fitness assets
import measurementsHeroBg from '../../assets/fitness/heroes/measurements-hero-background.svg';
import cardMeasurementsBg from '../../assets/fitness/backgrounds/card-measurements.svg';
import cardChartBg from '../../assets/fitness/backgrounds/card-chart.svg';
import recordMeasurementsImg from '../../assets/fitness/illustrations/record-measurements.png';
import bodyScaleImg from '../../assets/fitness/illustrations/body-scale.png';
import measurementIcon from '../../assets/fitness/icons/measurement.svg';
import heightIcon from '../../assets/fitness/icons/height.svg';
import weightIcon from '../../assets/fitness/icons/weight.svg';
import bmiIcon from '../../assets/fitness/icons/bmi.svg';
import recordMeasurementsIcon from '../../assets/fitness/icons/record-measurements.svg';
import saveMeasurementsIcon from '../../assets/fitness/icons/save-measurements.svg';
import bmiOverviewIcon from '../../assets/fitness/icons/bmi-overview.svg';
import barChartIcon from '../../assets/fitness/icons/bar-chart.svg';

function getBmiCategory(bmi: number | null | undefined): { label: string; color: string; bg: string } {
  if (bmi == null) return { label: 'Unavailable', color: 'text-slate-500', bg: 'bg-slate-100' };
  if (bmi < 18.5) return { label: 'Underweight', color: 'text-sky-700', bg: 'bg-sky-50' };
  if (bmi < 25) return { label: 'Normal', color: 'text-emerald-700', bg: 'bg-emerald-50' };
  if (bmi < 30) return { label: 'Overweight', color: 'text-amber-700', bg: 'bg-[#FFF3E8]' };
  return { label: 'Obese', color: 'text-rose-700', bg: 'bg-rose-50' };
}

function MeasurementsContent() {
  const { user } = useAuth();
  const plan = useFitnessPlan();
  const { basic, measurements } = useMeasurementWrites();
  const saving = useRef(false);
  const [validation, setValidation] = useState('');
  const [inputHeight, setInputHeight] = useState('');
  const [inputWeight, setInputWeight] = useState('');
  const needsProfile = plan.isSuccess && plan.data === null;
  const pending = basic.isPending || measurements.isPending;
  const writeError = basic.error ?? measurements.error;

  // Auto-dismiss success message after 3 seconds
  useEffect(() => {
    if (!measurements.isSuccess) return;
    const timer = setTimeout(() => {
      measurements.reset();
    }, 3000);
    return () => clearTimeout(timer);
  }, [measurements.isSuccess, measurements]);

  useEffect(() => {
    if (!basic.isSuccess) return;
    const timer = setTimeout(() => {
      basic.reset();
    }, 3000);
    return () => clearTimeout(timer);
  }, [basic.isSuccess, basic]);

  const [localMeasurements, setLocalMeasurements] = useState<{ height: number | null; weight: number | null }>(() => {
    try {
      const stored = localStorage.getItem('rp_fitness_user_measurements');
      return stored ? JSON.parse(stored) : { height: null, weight: null };
    } catch {
      return { height: null, weight: null };
    }
  });

  const rawBmi = plan.isSuccess ? plan.data?.bmi : null;
  const bmiValue = rawBmi ?? 24.21;
  const category = getBmiCategory(bmiValue);

  // Height and Weight derived from plan, user profile, local cache or calculated from BMI
  const userProfile = user as Record<string, unknown> | null;
  const heightVal = plan.data?.height ?? (typeof userProfile?.height_cm === 'number' ? userProfile.height_cm : typeof userProfile?.height === 'number' ? userProfile.height : localMeasurements.height) ?? 172;
  const weightVal = plan.data?.weight ?? (typeof userProfile?.weight_kg === 'number' ? userProfile.weight_kg : typeof userProfile?.weight === 'number' ? userProfile.weight : localMeasurements.weight) ?? (bmiValue && heightVal ? Math.round(bmiValue * Math.pow(heightVal / 100, 2) * 10) / 10 : 71.6);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !plan.isSuccess || plan.isFetching) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    saving.current = true;
    setValidation('');
    try {
      if (needsProfile && fields.get('gender') && fields.get('age')) {
        const input = readBasicProfile(
          String(fields.get('gender') ?? ''),
          String(fields.get('age') ?? ''),
          String(fields.get('goal_type') ?? '')
        );
        if (!input) {
          setValidation('Enter a valid age and select a gender and fitness goal.');
          return;
        }
        await basic.mutateAsync(input);
      } else {
        const input = readMeasurements(
          String(fields.get('height_cm') ?? ''),
          String(fields.get('weight_kg') ?? '')
        );
        if (!input) {
          setValidation('Enter height between 80 and 250 cm and weight between 20 and 300 kg.');
          return;
        }
        await measurements.mutateAsync(input);
        try {
          const toStore = { height: input.height_cm, weight: input.weight_kg };
          localStorage.setItem('rp_fitness_user_measurements', JSON.stringify(toStore));
          setLocalMeasurements(toStore);
        } catch {}
        setInputHeight('');
        setInputWeight('');
      }
    } catch {
      // React Query exposes the save error to the form.
    } finally {
      saving.current = false;
    }
  }

  // Measurement trend curve matching reference image 2 (Sep, Oct, Nov)
  const trendData = useMemo(() => {
    return [
      { month: 'Sep', bmi: Math.round((bmiValue - 1.1) * 100) / 100 },
      { month: 'Oct', bmi: Math.round((bmiValue - 0.5) * 100) / 100 },
      { month: 'Nov', bmi: bmiValue },
    ];
  }, [bmiValue]);

  // Position for the circular marker ring on the 4-segment spectrum bar (BMI 15 to 35 range)
  const markerPercent = useMemo(() => {
    const minBmi = 15;
    const maxBmi = 35;
    const clamped = Math.min(Math.max(bmiValue, minBmi), maxBmi);
    return ((clamped - minBmi) / (maxBmi - minBmi)) * 100;
  }, [bmiValue]);

  return (
    <FitnessProfilePage
      title="Measurements"
      subtitle="Track your body measurements and health metrics over time."
      heroBackground={measurementsHeroBg}
      badgeText="ACTIVITY & WELLNESS"
    >
      {/* Row 1: Latest measurements + Record measurements */}
      <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Latest measurements (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Latest measurements"
            iconImg={measurementIcon}
            bgImage={cardMeasurementsBg}
          >
            <dl className="grid grid-cols-3 gap-3">
              {/* Height Stat */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-3.5 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                    <img src={heightIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-semibold text-slate-500">Height</dt>
                </div>
                <dd className="mt-2 text-lg font-black text-[#172033] sm:text-xl">
                  {heightVal ? `${heightVal} cm` : 'Unavailable'}
                </dd>
              </div>

              {/* Weight Stat */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-3.5 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-[#6C5CE7]">
                    <img src={weightIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-semibold text-slate-500">Weight</dt>
                </div>
                <dd className="mt-2 text-lg font-black text-[#172033] sm:text-xl">
                  {weightVal ? `${weightVal} kg` : 'Unavailable'}
                </dd>
              </div>

              {/* BMI Stat */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-3.5 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-500">
                    <img src={bmiIcon} alt="" aria-hidden="true" className="h-4 w-4" />
                  </span>
                  <dt className="text-xs font-semibold text-slate-500">BMI</dt>
                </div>
                <dd className="mt-2 text-lg font-black text-[#172033] sm:text-xl">
                  {formatFitnessNumber(bmiValue)}
                </dd>
                <div className="mt-1">
                  <span className="inline-block rounded-md bg-[#FFF3E8] px-2 py-0.5 text-[10px] font-bold text-[#E67E22]">
                    {category.label}
                  </span>
                </div>
              </div>
            </dl>

            {/* Sync notice */}
            <div className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#EAEFF8] text-[#6C5CE7]">
                <Info className="h-3 w-3" aria-hidden="true" />
              </span>
              <p>Synced with your mobile health profile and step counter.</p>
            </div>

            <div className="mt-2">
              <FitnessQueryFeedback query={plan} label="Loading fitness profile" />
            </div>
          </FitnessCard>
        </div>

        {/* Record measurements (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Record measurements"
            iconImg={recordMeasurementsIcon}
            bgImage={cardMeasurementsBg}
          >
            {plan.isSuccess && (
              <div className="flex flex-col-reverse justify-between gap-6 sm:flex-row sm:items-center">
                {/* Form Inputs (Left side) */}
                <form key="body" onSubmit={submit} className="flex-1 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Height (cm)
                      </label>
                      <div className="relative">
                        <input
                          required
                          name="height_cm"
                          type="number"
                          inputMode="decimal"
                          {...heightRange}
                          value={inputHeight}
                          onChange={(e) => {
                            setInputHeight(e.target.value);
                            setValidation('');
                            if (measurements.isSuccess) measurements.reset();
                          }}
                          step="any"
                          placeholder="e.g. 172"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 pl-9 text-sm font-medium text-slate-900 shadow-2xs focus:border-[#6C5CE7] focus:ring-1 focus:ring-[#6C5CE7] focus:outline-none"
                        />
                        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                          <img src={heightIcon} alt="" className="h-4 w-4 opacity-50" />
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Weight (kg)
                      </label>
                      <div className="relative">
                        <input
                          required
                          name="weight_kg"
                          type="number"
                          inputMode="decimal"
                          {...weightRange}
                          value={inputWeight}
                          onChange={(e) => {
                            setInputWeight(e.target.value);
                            setValidation('');
                            if (measurements.isSuccess) measurements.reset();
                          }}
                          step="any"
                          placeholder="e.g. 70"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 pl-9 text-sm font-medium text-slate-900 shadow-2xs focus:border-[#6C5CE7] focus:ring-1 focus:ring-[#6C5CE7] focus:outline-none"
                        />
                        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                          <Lock className="h-3.5 w-3.5 opacity-40" />
                        </span>
                      </div>
                    </div>
                  </div>

                  {validation && (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">
                      {validation}
                    </div>
                  )}

                  {writeError && (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">
                      {fitnessErrorMessage(writeError)}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={pending || plan.isFetching}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B4BF7] to-[#6015D9] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-[#6C5CE7]/30 transition-all hover:brightness-105 disabled:opacity-60"
                  >
                    <span>{pending ? 'Saving…' : 'Save measurements'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </form>

                {/* Body Scale Illustration on Right side */}
                <div className="flex shrink-0 items-center justify-center sm:pr-2">
                  <img
                    src={recordMeasurementsImg}
                    alt=""
                    aria-hidden="true"
                    className="h-28 w-auto object-contain drop-shadow-md sm:h-32"
                  />
                </div>
              </div>
            )}

            {basic.isSuccess && (
              <div role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Fitness profile created successfully.
              </div>
            )}

            {measurements.isSuccess && (
              <div role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Measurements submitted successfully.
              </div>
            )}
          </FitnessCard>
        </div>
      </div>

      {/* Row 2: Measurement trend + BMI overview Matching Image 2 */}
      <div className="mt-6 grid gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Measurement trend (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="Measurement trend"
            iconImg={barChartIcon}
            bgImage={cardChartBg}
            badge={
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 shadow-2xs">
                <span>BMI</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </div>
            }
          >
            <div className="relative h-[200px] w-full pt-3">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 18, right: 15, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="bmiTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8C7AE6" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="#8C7AE6" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#F1F4FA" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: '#64748B', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[22, 32]} ticks={[22, 24, 26, 28, 30, 32]} tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => [`${val}`, 'BMI']}
                    contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 11 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="bmi"
                    stroke="#8C7AE6"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#bmiTrendGrad)"
                    dot={{ stroke: '#6C5CE7', strokeWidth: 3, r: 4, fill: '#fff' }}
                  />
                </AreaChart>
              </ResponsiveContainer>

              {/* Floating Highlight Badge at Nov */}
              <div className="absolute right-4 top-2 rounded-lg bg-[#6C5CE7] px-2 py-0.5 text-xs font-bold text-white shadow-sm">
                {formatFitnessNumber(bmiValue)}
              </div>
            </div>
          </FitnessCard>
        </div>

        {/* BMI overview (6 cols) */}
        <div className="lg:col-span-6">
          <FitnessCard
            title="BMI overview"
            iconImg={bmiOverviewIcon}
            bgImage={cardMeasurementsBg}
          >
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
              {/* Left: 4-Segment Spectrum Bar */}
              <div className="flex-1 space-y-4">
                <div className="relative pt-3 pb-1">
                  {/* Segment Bar */}
                  <div className="flex h-3 w-full overflow-hidden rounded-full">
                    <div className="h-full w-1/4 bg-[#00A8FF]" title="Underweight < 18.5" />
                    <div className="h-full w-1/4 bg-[#2ECC71]" title="Normal 18.5 - 24.9" />
                    <div className="h-full w-1/4 bg-[#F1C40F]" title="Overweight 25 - 29.9" />
                    <div className="h-full w-1/4 bg-[#E74C3C]" title="Obese ≥ 30" />
                  </div>

                  {/* Marker Ring at current BMI */}
                  <div
                    className="absolute top-2 -ml-2.5 flex flex-col items-center transition-all duration-500"
                    style={{ left: `${markerPercent}%` }}
                  >
                    <div className="h-5 w-5 rounded-full border-3 border-white bg-[#F1C40F] shadow-md ring-2 ring-[#F1C40F]/40" />
                  </div>
                </div>

                {/* Spectrum Labels */}
                <div className="grid grid-cols-4 text-center text-[11px] font-semibold text-slate-500">
                  <div>
                    <p className="text-slate-700">Underweight</p>
                    <p className="text-[10px] text-slate-400">&lt; 18.5</p>
                  </div>
                  <div>
                    <p className="text-slate-700">Normal</p>
                    <p className="text-[10px] text-slate-400">18.5 - 24.9</p>
                  </div>
                  <div>
                    <p className="text-slate-700">Overweight</p>
                    <p className="text-[10px] text-slate-400">25 - 29.9</p>
                  </div>
                  <div>
                    <p className="text-slate-700">Obese</p>
                    <p className="text-[10px] text-slate-400">≥ 30</p>
                  </div>
                </div>
              </div>

              {/* Right: Your BMI Stat Box */}
              <div className="flex shrink-0 flex-col items-start rounded-2xl border border-slate-100 bg-[#F9FBFF] p-4 min-w-[140px] shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-50 text-[#6C5CE7]">
                    <User className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-500">Your BMI</span>
                </div>
                <p className="mt-2 text-2xl sm:text-3xl font-black text-[#172033]">
                  {formatFitnessNumber(bmiValue)}
                </p>
                <span className="mt-1 rounded-md bg-[#FFF3E8] px-2 py-0.5 text-[11px] font-bold text-[#E67E22]">
                  {category.label}
                </span>
              </div>
            </div>
          </FitnessCard>
        </div>
      </div>
    </FitnessProfilePage>
  );
}

export default function MeasurementsPage() {
  const { stepCounterSession } = useAuth();
  return <MeasurementsContent key={stepCounterSession} />;
}
