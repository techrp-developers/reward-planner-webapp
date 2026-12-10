import type {
  StepCounterNumber,
  StepCounterRecord,
  TodayStepSummary,
  WeeklyStepRecord,
} from './stepCounterApi';
import type { CalendarDay } from './stepCounterResponse';

export function parseStepNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function getTodaySteps(summary: TodayStepSummary): number | null {
  return parseStepNumber(summary.steps) ?? parseStepNumber(summary.today_steps);
}

export function getStepNumber(record: StepCounterRecord | null | undefined, ...keys: string[]): number | null {
  if (!record) return null;
  for (const key of keys) {
    const value = parseStepNumber(record[key]);
    if (value !== null) return value;
  }
  return null;
}

export function getStepText(record: StepCounterRecord | null | undefined, ...keys: string[]): string | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

export function formatSteps(value: StepCounterNumber | undefined, fractionDigits = 0): string {
  const number = parseStepNumber(value);
  return number === null
    ? 'Unavailable'
    : number.toLocaleString('en-IN', { maximumFractionDigits: fractionDigits });
}

export function formatStepDate(value: string | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (!value) return 'Date unavailable';
  const normalized = value.includes(' ') ? value.replace(' ', 'T') : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-IN', options ?? {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface WeeklyChartPoint {
  date: string;
  label: string;
  steps: number | null;
}

export function buildSevenDaySeries(
  records: WeeklyStepRecord[],
  today = new Date(),
): WeeklyChartPoint[] {
  const stepsByDate = new Map<string, number>();
  for (const record of records) {
    if (typeof record.date !== 'string') continue;
    const dateKey = record.date.slice(0, 10);
    const steps = parseStepNumber(record.steps);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && steps !== null) {
      stepsByDate.set(dateKey, steps);
    }
  }

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index);
    const dateKey = localDateKey(date);
    return {
      date: dateKey,
      label: new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric' }).format(date),
      steps: stepsByDate.get(dateKey) ?? null,
    };
  });
}

export type CalendarDayState = 'completed' | 'missed' | 'future' | 'in-progress' | 'unrecorded';

export interface CalendarCell {
  day: number;
  date: string;
  record: CalendarDay | null;
  steps: number | null;
  goal: number | null;
  progress: number | null;
  state: CalendarDayState;
}

export function buildCalendarCells(
  month: string,
  records: Record<string, CalendarDay> | CalendarDay[],
  today = new Date(),
): CalendarCell[] {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || monthNumber < 1 || monthNumber > 12 || !Number.isInteger(monthNumber)) return [];

  const todayKey = localDateKey(today);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const daysByDate = new Map<string, CalendarDay>(Array.isArray(records) ? [] : Object.entries(records));
  if (Array.isArray(records)) {
    for (const record of records) {
      const dateValue = getStepText(record, 'date', 'activity_date', 'record_date');
      let dateKey = dateValue?.slice(0, 10);
      if (!dateKey) {
        const dayNumber = getStepNumber(record, 'day', 'day_of_month');
        if (dayNumber !== null && dayNumber >= 1 && dayNumber <= daysInMonth) {
          dateKey = `${month}-${String(dayNumber).padStart(2, '0')}`;
        }
      }
      if (dateKey) daysByDate.set(dateKey, record);
    }
  }

  return Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const record = daysByDate.get(date) ?? null;
    const steps = getStepNumber(record, 'steps', 'today_steps');
    const goal = getStepNumber(record, 'goal_steps', 'daily_goal');
    const calculatedProgress = steps !== null && goal !== null && goal > 0 ? steps / goal * 100 : null;
    const progress = getStepNumber(record, 'progress_percent') ?? calculatedProgress;
    const status = getStepText(record, 'status');
    let state: CalendarDayState = 'unrecorded';
    if (date > todayKey) state = 'future';
    else if (status === 'completed' || (status === null && progress !== null && progress >= 100)) state = 'completed';
    else if (date === todayKey || status === 'in_progress') state = 'in-progress';
    else if (status === 'missed' || (status === null && progress !== null)) state = 'missed';
    return { day, date, record, steps, goal, progress, state };
  });
}

export function hasFutureCalendarMisses(cells: CalendarCell[], missedDays: number | null): boolean {
  const future = cells.filter((cell) => cell.state === 'future');
  return future.some((cell) => cell.record?.status === 'missed') ||
    (future.length > 0 && missedDays !== null && missedDays > cells.length - future.length);
}

export function getCalendarOffset(month: string): number {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || !monthNumber || monthNumber > 12) return 0;
  return new Date(year, monthNumber - 1, 1).getDay();
}

export function getMonthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || !monthNumber || monthNumber > 12) return 'Month unavailable';
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' })
    .format(new Date(year, monthNumber - 1, 1));
}

export function getCurrentMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
