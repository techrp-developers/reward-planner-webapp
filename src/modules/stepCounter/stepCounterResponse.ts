export type StepCounterRecord = Record<string, unknown>;
export type StepCounterNumber = number | string | null;

export interface CalendarDay extends StepCounterRecord {
  status?: string;
  steps?: StepCounterNumber;
  goal_steps?: StepCounterNumber;
  distance_km?: StepCounterNumber;
  calories?: StepCounterNumber;
  active_minutes?: StepCounterNumber;
  progress_percent?: StepCounterNumber;
}

export interface MonthlyCalendar {
  month?: string;
  month_label?: string;
  summary?: StepCounterRecord;
  calendar?: Record<string, CalendarDay> | CalendarDay[];
}

export interface StepAchievementMilestone {
  achievement_id?: number;
  title?: string;
  description?: string;
  target_value?: StepCounterNumber;
  reward_coins?: StepCounterNumber;
  achieved?: boolean;
}

export interface StepAchievementGroup {
  group_id?: number;
  group_key?: string;
  title?: string;
  description?: string;
  milestones: StepAchievementMilestone[];
}

export class StepCounterResponseError extends Error {
  readonly kind: 'invalid' | 'rejected';

  constructor(message: string, kind: 'invalid' | 'rejected' = 'invalid') {
    super(message);
    this.name = 'StepCounterResponseError';
    this.kind = kind;
  }
}

export function describeStepCounterError(error: unknown, httpStatus?: number): string {
  switch (httpStatus) {
    case 401: return 'Your session could not access this section. Sign in again if your session has expired.';
    case 403: return 'Your account does not have access to this section.';
    case 404: return 'The Step Counter service could not find this section.';
    case 429: return 'The Step Counter service is receiving too many requests. Wait a moment before retrying.';
    case 500: return 'The Step Counter service encountered a server error.';
    case 503: return 'The Step Counter service is temporarily unavailable.';
  }
  if (error instanceof StepCounterResponseError) {
    return error.kind === 'rejected'
      ? 'The Step Counter service could not return data for this section.'
      : 'The Step Counter service returned data in an unexpected format.';
  }
  return 'Could not load this section. Try again.';
}

export function isStepCounterRecord(value: unknown): value is StepCounterRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unwrapStepCounterResponse(payload: unknown): unknown {
  let value = payload;
  let depth = 0;

  while (isStepCounterRecord(value) && 'data' in value && depth < 3) {
    if (value.success === false) {
      const message = typeof value.message === 'string' ? value.message : 'Step Counter data is unavailable.';
      throw new StepCounterResponseError(message, 'rejected');
    }
    value = value.data;
    depth += 1;
  }

  if (isStepCounterRecord(value) && value.success === false) {
    const message = typeof value.message === 'string' ? value.message : 'Step Counter data is unavailable.';
    throw new StepCounterResponseError(message, 'rejected');
  }

  if (value === undefined || value === null) {
    throw new StepCounterResponseError('The Step Counter service returned an empty response.');
  }

  return value;
}

export function parseMonthlyCalendar(payload: unknown): MonthlyCalendar {
  const record = Array.isArray(payload) ? { calendar: payload } : payload;
  if (!isStepCounterRecord(record) || !('calendar' in record || 'summary' in record)) {
    throw new StepCounterResponseError('The monthly calendar response does not include calendar or summary data.');
  }
  if ('calendar' in record) {
    const calendar = record.calendar;
    const validDays = Array.isArray(calendar)
      ? calendar.every(isStepCounterRecord)
      : isStepCounterRecord(calendar) && Object.entries(calendar).every(([date, day]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) && isStepCounterRecord(day));
    if (!validDays) {
      throw new StepCounterResponseError('The monthly calendar response contains malformed day records.');
    }
  }
  const summary = record.summary;
  if (summary != null && !isStepCounterRecord(summary)) {
    throw new StepCounterResponseError('The monthly calendar response contains a malformed summary.');
  }
  return {
    month: typeof record.month === 'string' ? record.month : undefined,
    month_label: typeof record.month_label === 'string' ? record.month_label : undefined,
    summary: isStepCounterRecord(summary) ? summary : undefined,
    calendar: record.calendar as MonthlyCalendar['calendar'],
  };
}

export function parseStepAchievements(payload: unknown): StepAchievementGroup[] {
  if (!Array.isArray(payload)) {
    throw new StepCounterResponseError('The achievements response does not contain a list of groups.');
  }
  return payload.map((group) => {
    if (!isStepCounterRecord(group) || !Array.isArray(group.milestones) ||
      !group.milestones.every(isStepCounterRecord)) {
      throw new StepCounterResponseError('The achievements response contains malformed groups or milestones.');
    }
    return {
      group_id: typeof group.group_id === 'number' ? group.group_id : undefined,
      group_key: typeof group.group_key === 'string' ? group.group_key : undefined,
      title: typeof group.title === 'string' ? group.title : undefined,
      description: typeof group.description === 'string' ? group.description : undefined,
      milestones: group.milestones.map((milestone) => ({
        achievement_id: typeof milestone.achievement_id === 'number' ? milestone.achievement_id : undefined,
        title: typeof milestone.title === 'string' ? milestone.title : undefined,
        description: typeof milestone.description === 'string' ? milestone.description : undefined,
        target_value: readAchievementNumber(milestone.target_value),
        reward_coins: readAchievementNumber(milestone.reward_coins),
        achieved: typeof milestone.achieved === 'boolean' ? milestone.achieved : undefined,
      })),
    };
  });
}

function readAchievementNumber(value: unknown): StepCounterNumber | undefined {
  if (value === null) return null;
  return typeof value === 'number' || typeof value === 'string' ? value : undefined;
}
