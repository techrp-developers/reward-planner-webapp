import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import {
  getFitnessGoal, getFitnessPlan, getFitnessStatus,
  saveBasicFitnessProfile, saveFitnessGoal, saveMeasurements,
} from './fitnessProfileApi';

function useFitnessScope() {
  const { isAuthenticated, stepCounterSession } = useAuth();
  // The fitness prefix already clears on account changes and sign-out.
  const fitnessKey = ['step-counter', stepCounterSession] as const;
  const profileKey = [...fitnessKey, 'profile'] as const;
  return { fitnessKey, profileKey, options: { enabled: isAuthenticated, staleTime: 60_000, retry: false } };
}

export function useFitnessPlan() {
  const { profileKey, options } = useFitnessScope();
  return useQuery({ ...options, queryKey: [...profileKey, 'plan'], queryFn: ({ signal }) => getFitnessPlan(signal) });
}

export function useMyFitnessPlan() {
  const plan = useFitnessPlan();
  const { profileKey, options } = useFitnessScope();
  const goal = useQuery({ ...options, queryKey: [...profileKey, 'goal'], queryFn: ({ signal }) => getFitnessGoal(signal) });
  const status = useQuery({ ...options, queryKey: [...profileKey, 'status'], queryFn: ({ signal }) => getFitnessStatus(signal) });
  return { plan, goal, status };
}

export function useMeasurementWrites() {
  const { profileKey } = useFitnessScope();
  const client = useQueryClient();
  const refreshProfile = () => client.invalidateQueries({ queryKey: profileKey });
  const measurements = useMutation({ mutationFn: saveMeasurements, onSuccess: refreshProfile, gcTime: 0 });
  const basic = useMutation({ mutationFn: saveBasicFitnessProfile, onSuccess: refreshProfile, gcTime: 0 });
  return { measurements, basic };
}

export function useFitnessGoalWrite() {
  const { fitnessKey } = useFitnessScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveFitnessGoal,
    onSuccess: () => client.invalidateQueries({ queryKey: fitnessKey }),
    gcTime: 0,
  });
}
