import { queryOptions, useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { getTodaySteps } from './stepCounterData';
import {
  getFitnessStreak,
  getMonthlyCalendar,
  getStepAchievements,
  getStepDashboard,
  getStepRewardHistory,
  getStepWalletSummary,
  getTodayHourlyStats,
  getTodayStepSummary,
  getWeeklyStepProgress,
} from './stepCounterApi';

const fitnessOptions = {
  staleTime: 60_000,
  retry: false,
  // The app-wide default turns focus refetching off; steps keep changing as the mobile app uploads them.
  refetchOnWindowFocus: true,
};

// Today's figures: re-read every minute while the page is visible (read-only GETs; never in a background tab).
const liveTodayOptions = {
  refetchInterval: 60_000,
  refetchIntervalInBackground: false,
};

function todaySummaryOptions(session: number, enabled: boolean) {
  return queryOptions({
    ...fitnessOptions,
    ...liveTodayOptions,
    enabled,
    retryOnMount: false,
    queryKey: ['step-counter', session, 'today-summary'],
    queryFn: ({ signal }) => getTodayStepSummary(signal),
  });
}

export function useTodayStepCount() {
  const { isAuthenticated, stepCounterSession } = useAuth();
  const { data } = useQuery({
    ...todaySummaryOptions(stepCounterSession, isAuthenticated),
    select: getTodaySteps,
  });
  return data ?? null;
}

export function useStepCounterQueries(month: string) {
  const { isAuthenticated, stepCounterSession } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['step-counter', stepCounterSession];
  const options = { ...fitnessOptions, enabled: isAuthenticated };
  const refreshing = useIsFetching({ queryKey }) > 0;
  const refreshAll = () => isAuthenticated
    ? queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false })
    : Promise.resolve();

  const dashboard = useQuery({
    ...options,
    ...liveTodayOptions,
    queryKey: [...queryKey, 'dashboard'],
    queryFn: ({ signal }) => getStepDashboard(signal),
  });
  const todaySummary = useQuery(todaySummaryOptions(stepCounterSession, isAuthenticated));
  const weeklyProgress = useQuery({
    ...options,
    ...liveTodayOptions,
    queryKey: [...queryKey, 'weekly-progress'],
    queryFn: ({ signal }) => getWeeklyStepProgress(signal),
  });
  const streak = useQuery({
    ...options,
    queryKey: [...queryKey, 'fitness-streak'],
    queryFn: ({ signal }) => getFitnessStreak(signal),
  });
  const hourlyActivity = useQuery({
    ...options,
    ...liveTodayOptions,
    queryKey: [...queryKey, 'hourly-activity'],
    queryFn: ({ signal }) => getTodayHourlyStats(signal),
  });
  const calendar = useQuery({
    ...options,
    queryKey: [...queryKey, 'calendar', month],
    queryFn: ({ signal }) => getMonthlyCalendar(month, signal),
  });
  const achievements = useQuery({
    ...options,
    queryKey: [...queryKey, 'achievements'],
    queryFn: ({ signal }) => getStepAchievements(signal),
  });
  const rewards = useQuery({
    ...options,
    queryKey: [...queryKey, 'rewards-summary'],
    queryFn: ({ signal }) => getStepWalletSummary(signal),
  });
  const rewardHistory = useQuery({
    ...options,
    queryKey: [...queryKey, 'reward-history'],
    queryFn: ({ signal }) => getStepRewardHistory(signal),
  });

  return {
    dashboard,
    todaySummary,
    weeklyProgress,
    streak,
    hourlyActivity,
    calendar,
    achievements,
    rewards,
    rewardHistory,
    refreshing,
    refreshAll,
  };
}
