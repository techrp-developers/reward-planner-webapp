/**
 * ============================================================================
 * FITNESS FEATURE FLAGS
 * ============================================================================
 * ENABLE_MY_PLAN: Controls visibility and accessibility of the "My Plan" page.
 * 
 * - When false: Hides "My Plan" tab from navigation and redirects `/my-plan`
 *   to `/step-counter`. The full MyPlanPage implementation is preserved intact.
 * - When true: Restores "My Plan" tab in navigation and enables the `/my-plan` route.
 * 
 * TO RE-ENABLE "MY PLAN":
 * Change `export const ENABLE_MY_PLAN = false;` to `export const ENABLE_MY_PLAN = true;` below.
 * ============================================================================
 */
export const ENABLE_MY_PLAN = false;

const goalTypes = ['weight_loss', 'weight_gain', 'stay_healthy'] as const;
const genders = ['male', 'female', 'other'] as const;
type GoalType = typeof goalTypes[number];
type Gender = typeof genders[number];

export const fitnessGoalOptions: Record<GoalType, string> = {
  weight_loss: 'Weight loss',
  weight_gain: 'Weight gain',
  stay_healthy: 'Stay healthy',
};

export const fitnessGenderOptions: Record<Gender, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
};

export type MeasurementsInput = { height_cm: number; weight_kg: number };
export type BasicProfileInput = { gender: Gender; age: number; goal_type: GoalType };
export const heightRange = { min: 80, max: 250 };
export const weightRange = { min: 20, max: 300 };
export const ageRange = { min: 13, max: 120 };
export const dailyStepRange = { min: 1000, max: 30000 };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function number(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function inRange(value: string, range: { min: number; max: number }): number | null {
  const parsed = number(value);
  return parsed !== null && parsed >= range.min && parsed <= range.max ? parsed : null;
}

export function readMeasurements(height: string, weight: string): MeasurementsInput | null {
  const height_cm = inRange(height, heightRange);
  const weight_kg = inRange(weight, weightRange);
  return height_cm === null || weight_kg === null ? null : { height_cm, weight_kg };
}

export function readBasicProfile(gender: string, age: string, goal: string): BasicProfileInput | null {
  const value = inRange(age, ageRange);
  if (value === null || !Number.isInteger(value) || !genders.includes(gender as Gender) ||
    !goalTypes.includes(goal as GoalType)) return null;
  return { gender: gender as Gender, age: value, goal_type: goal as GoalType };
}

export function parseFitnessPlan(payload: unknown) {
  const plan = record(payload);
  if (!plan || plan.success === false || !('bmi' in plan || 'recommended_steps' in plan || 'weekly_plan' in plan)) {
    throw new Error('The fitness service returned an unexpected plan format.');
  }
  const saved = record(plan.current_goal);
  const weeks = Array.isArray(plan.weekly_plan) ? plan.weekly_plan.map((entry: unknown) => {
    const row = record(entry);
    const week = number(row?.week);
    const steps = number(row?.steps);
    if (!Number.isInteger(week) || week < 1 || week > 4 || steps === null) {
      throw new Error('The fitness service returned an unexpected weekly schedule.');
    }
    return { week, steps };
  }) : [];
  if (new Set(weeks.map(({ week }) => week)).size !== weeks.length) {
    throw new Error('The fitness service returned duplicate schedule weeks.');
  }
  return {
    bmi: number(plan.bmi),
    category: text(plan.category),
    height: number(plan.height ?? plan.height_cm ?? (record(plan.profile)?.height_cm) ?? (record(plan.profile)?.height) ?? (record(plan.body)?.height_cm)),
    weight: number(plan.weight ?? plan.weight_kg ?? (record(plan.profile)?.weight_kg) ?? (record(plan.profile)?.weight) ?? (record(plan.body)?.weight_kg)),
    recommendedSteps: number(plan.recommended_steps),
    recommendedMinutes: number(plan.recommended_minutes),
    goal: text(plan.goal),
    currentGoal: saved ? { steps: number(saved.daily_steps), startDate: text(saved.start_date) } : null,
    dailyRewardCoins: number(plan.daily_reward_coins),
    weeks: weeks.sort((a, b) => a.week - b.week),
  };
}

export function parseFitnessGoal(payload: unknown) {
  if (payload === null) return null;
  const goal = record(payload);
  if (!goal || goal.success === false || !('daily_steps' in goal || 'daily_active_minutes' in goal)) {
    throw new Error('The fitness service returned an unexpected saved goal format.');
  }
  return { steps: number(goal.daily_steps), activeMinutes: number(goal.daily_active_minutes) };
}

export function parseFitnessStatus(payload: unknown): boolean {
  const status = record(payload);
  if (status?.success !== true || typeof status.is_completed !== 'boolean') {
    throw new Error('The fitness service returned an unexpected setup status format.');
  }
  return status.is_completed;
}

export function isMissingFitnessProfile(status: number | undefined, data: unknown): boolean {
  return status === 400 && record(data)?.message === 'Profile not found';
}

export function confirmFitnessWrite(payload: unknown, expectedMessage: string, expectSuccess = false) {
  const result = record(payload);
  if (result?.message !== expectedMessage || result.success === false || (expectSuccess && result.success !== true)) {
    throw new Error('The fitness service could not confirm the save. Refresh before trying again.');
  }
}

export function formatFitnessNumber(value: number | null | undefined, unit = ''): string {
  return value == null ? 'Unavailable' : value.toLocaleString('en-IN', { maximumFractionDigits: 2 }) + unit;
}

export function formatFitnessDate(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Unavailable';
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return 'Unavailable';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}
