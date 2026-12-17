import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCalendarCells,
  buildSevenDaySeries,
  getCalendarOffset,
  getTodaySteps,
  hasFutureCalendarMisses,
  parseStepNumber,
} from '../src/modules/stepCounter/stepCounterData.ts';
import {
  describeStepCounterError,
  parseMonthlyCalendar,
  parseStepAchievements,
  unwrapStepCounterResponse,
} from '../src/modules/stepCounter/stepCounterResponse.ts';

const novemberCalendarResponse = {
  success: true,
  month: '2026-11',
  month_label: 'November 2026',
  summary: {
    completed_days: 1,
    missed_days: 29,
    total_steps: 42317,
    total_calories: 1693,
    total_distance_km: 33.86,
    total_active_minutes: 38,
  },
  calendar: {
    '2026-11-14': {
      status: 'completed', steps: 6717, goal_steps: 5500,
      distance_km: 5.37, calories: 269, active_minutes: 6, progress_percent: 100,
    },
    '2026-11-24': {
      status: 'missed', steps: 2000, goal_steps: 5500,
      distance_km: 1.6, calories: 80, active_minutes: 2, progress_percent: 36.36363636363637,
    },
  },
};

test('step values preserve valid zero and reject missing or malformed data', () => {
  assert.equal(parseStepNumber(0), 0);
  assert.equal(parseStepNumber('0'), 0);
  assert.equal(parseStepNumber('6540'), 6540);
  assert.equal(parseStepNumber(undefined), null);
  assert.equal(parseStepNumber('not-a-number'), null);
  assert.equal(parseStepNumber(-1), null);
});

test('today step selection preserves zero and falls back to a valid summary field', () => {
  assert.equal(getTodaySteps({ steps: 0, today_steps: '6540' }), 0);
  assert.equal(getTodaySteps({ steps: 'invalid', today_steps: '6540' }), 6540);
  assert.equal(getTodaySteps({ steps: null }), null);
});

test('weekly chart is chronological and marks days missing from API as unrecorded', () => {
  const series = buildSevenDaySeries(
    [
      { date: '2026-11-24', steps: 6540 },
      { date: '2026-11-20', steps: 0 },
    ],
    new Date(2026, 10, 24),
  );
  assert.equal(series.length, 7);
  assert.deepEqual(series.map((point) => point.date), [
    '2026-11-18',
    '2026-11-19',
    '2026-11-20',
    '2026-11-21',
    '2026-11-22',
    '2026-11-23',
    '2026-11-24',
  ]);
  assert.equal(series[2].steps, 0);
  assert.equal(series[0].steps, null);
  assert.equal(series[6].steps, 6540);
});

test('monthly calendar only marks days backed by API records', () => {
  const cells = buildCalendarCells('2026-11', [
    { date: '2026-11-02', steps: '0', goal_steps: 5000 },
    { date: '2026-11-24', steps: 6000, goal_steps: 5000 },
  ]);
  assert.equal(cells.length, 30);
  assert.equal(cells[1].record !== null, true);
  assert.equal(cells[1].steps, 0);
  assert.equal(cells[23].steps, 6000);
  assert.equal(cells[0].record, null);
  assert.equal(getCalendarOffset('2026-11'), new Date(2026, 10, 1).getDay());
});

test('monthly calendar parses the direct authenticated payload and preserves supplied metrics', () => {
  const response = { status: 200, data: novemberCalendarResponse };
  const result = parseMonthlyCalendar(unwrapStepCounterResponse(response.data));
  assert.equal(result.month_label, 'November 2026');
  assert.deepEqual(result.summary, novemberCalendarResponse.summary);
  assert.deepEqual(result.calendar, novemberCalendarResponse.calendar);
  assert.deepEqual(
    parseMonthlyCalendar(unwrapStepCounterResponse({ success: true, data: response.data })),
    result,
  );

  const cells = buildCalendarCells(result.month, result.calendar, new Date(2026, 10, 24));
  assert.equal(cells.length, 30);
  assert.equal(cells[0].date, '2026-11-01');
  assert.equal(cells[29].date, '2026-11-30');
  assert.equal(cells[13].state, 'completed');
  assert.equal(cells[13].progress, 100);
  assert.equal(cells[23].state, 'in-progress');
  assert.equal(cells[23].record.status, 'missed');
  assert.equal(cells[23].progress, 36.36363636363637);
  assert.equal(cells[24].state, 'future');
  assert.equal(hasFutureCalendarMisses(cells, result.summary.missed_days), true);
  assert.equal(result.summary.missed_days, 29);
});

test('zero-step misses stay visible and future misses do not enter the missed day state', () => {
  const zeroSteps = { status: 'missed', steps: 0, goal_steps: 5500, progress_percent: 0 };
  const records = {
    '2026-11-01': zeroSteps,
    '2026-11-14': { status: 'missed', steps: 6000, goal_steps: 5500, progress_percent: 100 },
    '2026-11-26': zeroSteps,
  };
  const cells = buildCalendarCells('2026-11', records, new Date(2026, 10, 24));
  assert.equal(cells[0].state, 'missed');
  assert.equal(cells[0].steps, 0);
  assert.equal(cells[0].progress, 0);
  assert.equal(cells[13].state, 'missed');
  assert.equal(cells[25].state, 'future');
  assert.equal(cells.filter(({ state }) => state === 'missed').length, 2);
  assert.equal(hasFutureCalendarMisses(cells, 2), true);
  assert.equal(hasFutureCalendarMisses(buildCalendarCells('2026-11', {}, new Date(2026, 10, 24)), 2), false);
});

test('monthly calendar preserves legacy arrays and empty months and rejects malformed records', () => {
  const legacy = [{ date: '2026-11-14', steps: 6717 }];
  assert.deepEqual(parseMonthlyCalendar(legacy).calendar, legacy);
  assert.deepEqual(parseMonthlyCalendar({ calendar: legacy }).calendar, legacy);
  assert.deepEqual(parseMonthlyCalendar({ calendar: {} }).calendar, {});
  assert.throws(() => parseMonthlyCalendar({ calendar: { '2026-11-14': null } }), /malformed day records/);
  assert.throws(() => parseMonthlyCalendar({ calendar: { invalid: {} } }), /malformed day records/);
  assert.throws(() => parseMonthlyCalendar({ calendar: {}, summary: [] }), /malformed summary/);
});

test('response wrappers are unwrapped and unsuccessful/missing data is rejected', () => {
  assert.deepEqual(
    unwrapStepCounterResponse({ success: true, data: { success: true, data: { steps: 12 } } }),
    { steps: 12 },
  );
  assert.throws(
    () => unwrapStepCounterResponse({ success: false, message: 'Not authorized', data: null }),
    /Not authorized/,
  );
  assert.throws(() => unwrapStepCounterResponse(null), /empty response/);
});

test('grouped achievement responses use each milestone’s explicit completion status', () => {
  const response = [{
    group_id: 1,
    group_key: 'walking',
    title: 'Walking Enthusiast',
    icon: null,
    milestones: [
      { achievement_id: 1, title: 'First milestone', target_value: 1, reward_coins: 5, achieved: true },
      { achievement_id: 2, title: 'Next milestone', target_value: '5', reward_coins: 0, achieved: false },
      { achievement_id: 3, title: 'Later milestone', target_value: null, reward_coins: null, achieved: null },
    ],
  }];
  const [group] = parseStepAchievements(unwrapStepCounterResponse(response));
  assert.equal(group.title, 'Walking Enthusiast');
  assert.deepEqual(group.milestones.map(({ achieved }) => achieved), [true, false, undefined]);
  assert.equal(parseStepNumber(group.milestones[1].target_value), 5);
  assert.equal(parseStepNumber(group.milestones[1].reward_coins), 0);
  assert.equal(parseStepNumber(group.milestones[2].reward_coins), null);
  assert.deepEqual(parseStepAchievements(unwrapStepCounterResponse({ data: response })), [group]);
  assert.deepEqual(parseStepAchievements([]), []);
  assert.throws(() => parseStepAchievements([{ title: 'Walking Enthusiast' }]), /malformed groups or milestones/);
  assert.throws(() => parseStepAchievements([{ milestones: [null] }]), /malformed groups or milestones/);
});

test('Step Counter distinguishes HTTP, backend rejection and response format errors', () => {
  const errors = [
    [401, /sign in again/i],
    [403, /account does not have access/i],
    [404, /could not find/i],
    [429, /wait a moment/i],
    [500, /server error/i],
    [503, /temporarily unavailable/i],
  ];
  for (const [status, expected] of errors) {
    assert.match(describeStepCounterError(new Error(), status), expected);
  }
  assert.throws(
    () => unwrapStepCounterResponse({ success: false, message: 'Backend detail' }),
    (error) => /could not return data/.test(describeStepCounterError(error)),
  );
  assert.throws(
    () => parseStepAchievements({}),
    (error) => /unexpected format/.test(describeStepCounterError(error)),
  );
});
