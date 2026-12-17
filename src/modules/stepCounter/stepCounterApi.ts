import api from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import {
  isStepCounterRecord,
  parseMonthlyCalendar,
  parseStepAchievements,
  StepCounterResponseError,
  unwrapStepCounterResponse,
} from './stepCounterResponse';
import type { MonthlyCalendar, StepAchievementGroup, StepCounterNumber, StepCounterRecord } from './stepCounterResponse';

export type { MonthlyCalendar, StepCounterNumber, StepCounterRecord } from './stepCounterResponse';

export interface StepDashboard {
  today_steps?: StepCounterNumber;
  goal_steps?: StepCounterNumber;
}

export interface TodayStepSummary extends StepDashboard {
  steps?: StepCounterNumber;
  progress_percent?: StepCounterNumber;
  distance_km?: StepCounterNumber;
  calories?: StepCounterNumber;
  active_minutes?: StepCounterNumber;
}

export interface WeeklyStepRecord extends StepCounterRecord {
  date?: string;
  steps?: StepCounterNumber;
}

export interface FitnessStreak {
  current_streak?: StepCounterNumber;
  longest_streak?: StepCounterNumber;
}

export interface HourlyStepRecord extends StepCounterRecord {
  time?: string;
  steps?: StepCounterNumber;
}

export interface StepWalletSummary extends StepCounterRecord {
  balance?: StepCounterNumber;
  step_coins?: StepCounterNumber;
  expiring_coins?: StepCounterNumber;
  expiry_date?: string | null;
}

function requireRecord(value: unknown, endpointName: string): StepCounterRecord {
  if (!isStepCounterRecord(value)) {
    throw new StepCounterResponseError(`The ${endpointName} response has an invalid format.`);
  }
  return value;
}

function requireArray(value: unknown, endpointName: string, keys: string[] = []): StepCounterRecord[] {
  if (Array.isArray(value)) {
    if (value.every(isStepCounterRecord)) return value;
    throw new StepCounterResponseError(`The ${endpointName} response contains malformed records.`);
  }
  if (isStepCounterRecord(value)) {
    for (const key of keys) {
      if (Array.isArray(value[key])) {
        if (value[key].every(isStepCounterRecord)) return value[key];
        throw new StepCounterResponseError(`The ${endpointName} response contains malformed records.`);
      }
    }
  }
  throw new StepCounterResponseError(`The ${endpointName} response has an invalid format.`);
}

async function getPayload(
  endpoint: string,
  signal?: AbortSignal,
  params?: Record<string, string>,
): Promise<unknown> {
  const response = await api.get<unknown>(endpoint, { signal, params });
  return unwrapStepCounterResponse(response.data);
}

export async function getStepDashboard(signal?: AbortSignal): Promise<StepDashboard> {
  const record = requireRecord(
    await getPayload(ENDPOINTS.stepCounter.dashboard, signal),
    'dashboard',
  );
  if (!('today_steps' in record) && !('goal_steps' in record)) {
    throw new StepCounterResponseError('The dashboard response does not include step or goal data.');
  }
  return record as StepDashboard;
}

export async function getTodayStepSummary(signal?: AbortSignal): Promise<TodayStepSummary> {
  const record = requireRecord(
    await getPayload(ENDPOINTS.stepCounter.todaySummary, signal),
    "today's summary",
  );
  if (!['steps', 'today_steps', 'goal_steps', 'progress_percent', 'distance_km', 'calories', 'active_minutes']
    .some((key) => key in record)) {
    throw new StepCounterResponseError("Today's summary response does not include recognized activity fields.");
  }
  return record as TodayStepSummary;
}

export async function getWeeklyStepProgress(signal?: AbortSignal): Promise<WeeklyStepRecord[]> {
  return requireArray(
    await getPayload(ENDPOINTS.stepCounter.weeklyProgress, signal),
    'weekly progress',
    ['weekly_progress', 'progress', 'records', 'items'],
  ) as WeeklyStepRecord[];
}

export async function getFitnessStreak(signal?: AbortSignal): Promise<FitnessStreak> {
  const record = requireRecord(
    await getPayload(ENDPOINTS.stepCounter.fitnessStreak, signal),
    'fitness streak',
  );
  if (!('current_streak' in record) && !('longest_streak' in record)) {
    throw new StepCounterResponseError('The fitness streak response does not include streak data.');
  }
  return record as FitnessStreak;
}

export async function getTodayHourlyStats(signal?: AbortSignal): Promise<HourlyStepRecord[]> {
  return requireArray(
    await getPayload(ENDPOINTS.stepCounter.todayHourlyStats, signal),
    'hourly activity',
    ['hours', 'stats', 'activity', 'items'],
  ) as HourlyStepRecord[];
}

export async function getMonthlyCalendar(
  month: string,
  signal?: AbortSignal,
): Promise<MonthlyCalendar> {
  const value = await getPayload(ENDPOINTS.stepCounter.monthlyCalendar, signal, { month });
  return parseMonthlyCalendar(value);
}

export async function getStepAchievements(signal?: AbortSignal): Promise<StepAchievementGroup[]> {
  return parseStepAchievements(await getPayload(ENDPOINTS.stepCounter.achievements, signal));
}

export async function getStepWalletSummary(signal?: AbortSignal): Promise<StepWalletSummary> {
  const record = requireRecord(
    await getPayload(ENDPOINTS.stepCounter.walletSummary, signal),
    'step rewards summary',
  );
  if (!['balance', 'step_coins', 'expiring_coins', 'expiry_date']
    .some((key) => key in record)) {
    throw new StepCounterResponseError('The step rewards response does not include recognized wallet fields.');
  }
  return record as StepWalletSummary;
}

export async function getStepRewardHistory(signal?: AbortSignal): Promise<StepCounterRecord[]> {
  return requireArray(
    await getPayload(ENDPOINTS.stepCounter.rewardHistory, signal),
    'step reward history',
    ['history', 'transactions', 'items', 'records'],
  );
}
