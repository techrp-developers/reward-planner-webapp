import { isAxiosError } from 'axios';
import api from '../../api/client';
import { ENDPOINTS } from '../../api/endpoints';
import {
  confirmFitnessWrite,
  isMissingFitnessProfile,
  parseFitnessGoal,
  parseFitnessPlan,
  parseFitnessStatus,
} from './fitnessProfileData';
import type { BasicProfileInput, MeasurementsInput } from './fitnessProfileData';

const routes = ENDPOINTS.fitnessProfile;

export async function getFitnessPlan(signal: AbortSignal) {
  try {
    const { data } = await api.get<unknown>(routes.plan, { signal });
    return parseFitnessPlan(data);
  } catch (error) {
    if (isAxiosError(error) && isMissingFitnessProfile(error.response?.status, error.response?.data)) return null;
    throw error;
  }
}

export async function getFitnessGoal(signal: AbortSignal) {
  const { data } = await api.get<unknown>(routes.goal, { signal });
  return parseFitnessGoal(data);
}

export async function getFitnessStatus(signal: AbortSignal) {
  const { data } = await api.get<unknown>(routes.status, { signal });
  return parseFitnessStatus(data);
}

export async function saveMeasurements(input: MeasurementsInput) {
  const { data } = await api.post<unknown>(routes.body, input);
  confirmFitnessWrite(data, 'Body profile updated');
}

export async function saveBasicFitnessProfile(input: BasicProfileInput) {
  const { data } = await api.post<unknown>(routes.basic, input);
  confirmFitnessWrite(data, 'Profile updated', true);
}

export async function saveFitnessGoal(daily_steps: number) {
  const { data } = await api.post<unknown>(routes.selectGoal, { daily_steps });
  confirmFitnessWrite(data, 'Goal set successfully');
}
