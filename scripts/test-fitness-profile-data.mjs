import assert from 'node:assert/strict';
import test from 'node:test';
import {
  confirmFitnessWrite,
  dailyStepRange,
  formatFitnessDate,
  formatFitnessNumber,
  inRange,
  isMissingFitnessProfile,
  parseFitnessGoal,
  parseFitnessPlan,
  parseFitnessStatus,
  readBasicProfile,
  readMeasurements,
} from '../src/modules/fitnessProfile/fitnessProfileData.ts';

test('plan uses direct documented fields and distinguishes saved goals from recommendations', () => {
  const plan = parseFitnessPlan({
    bmi: '22.86', category: 'normal', recommended_steps: 7000, recommended_minutes: 45,
    goal: 'Stay Healthy', current_goal: { daily_steps: '6000', start_date: '2026-11-01' },
    daily_reward_coins: 5, weekly_plan: [
      { week: 1, steps: 5000 }, { week: 2, steps: 5500 },
      { week: 3, steps: 6500 }, { week: 4, steps: 7000 },
    ],
  });
  assert.equal(plan.bmi, 22.86);
  assert.equal(plan.recommendedSteps, 7000);
  assert.deepEqual(plan.currentGoal, { steps: 6000, startDate: '2026-11-01' });
  assert.deepEqual(plan.weeks.map(({ steps }) => steps), [5000, 5500, 6500, 7000]);
  assert.equal(formatFitnessDate(plan.currentGoal.startDate), '1 Nov 2026');
  assert.equal(formatFitnessDate('2026-02-30'), 'Unavailable');
});

test('missing values stay unavailable and unsupported payloads raise an error', () => {
  const plan = parseFitnessPlan({ bmi: null, goal: 'Stay Healthy', current_goal: null });
  assert.equal(plan.bmi, null);
  assert.equal(plan.currentGoal, null);
  assert.deepEqual(plan.weeks, []);
  assert.equal(formatFitnessNumber(plan.bmi), 'Unavailable');
  assert.equal(formatFitnessNumber(0, ' min'), '0 min');
  assert.throws(() => parseFitnessPlan({ data: { bmi: '22.86' } }), /unexpected plan format/);
  assert.throws(() => parseFitnessPlan({ weekly_plan: [{ week: 1, steps: null }] }), /unexpected weekly schedule/);
  assert.throws(() => parseFitnessPlan({ weekly_plan: [{ week: 1, steps: 5000 }, { week: 1, steps: 5500 }] }), /duplicate schedule/);
});

test('goal JSON null and incomplete onboarding are successful empty or inactive states', () => {
  assert.equal(parseFitnessGoal(null), null);
  assert.deepEqual(parseFitnessGoal({ daily_steps: '5500', daily_active_minutes: 0 }), { steps: 5500, activeMinutes: 0 });
  assert.deepEqual(parseFitnessGoal({ daily_steps: null, daily_active_minutes: null }), { steps: null, activeMinutes: null });
  assert.equal(parseFitnessStatus({ success: true, is_completed: false }), false);
  assert.equal(parseFitnessStatus({ success: true, is_completed: true }), true);
  assert.throws(() => parseFitnessStatus({ success: true, is_completed: null }), /unexpected setup status/);
  assert.throws(() => parseFitnessGoal({ success: false }), /unexpected saved goal/);
  assert.equal(isMissingFitnessProfile(400, { success: false, message: 'Profile not found' }), true);
  assert.equal(isMissingFitnessProfile(401, { success: false, message: 'Profile not found' }), false);
});

test('input validation preserves the supported write payloads without submitting them', () => {
  assert.deepEqual(readMeasurements('175.5', '70.25'), { height_cm: 175.5, weight_kg: 70.25 });
  assert.deepEqual(readMeasurements('80', '300'), { height_cm: 80, weight_kg: 300 });
  assert.equal(readMeasurements('79', '70'), null);
  assert.equal(readMeasurements('175', ''), null);
  assert.equal(readMeasurements('175', '301'), null);
  assert.deepEqual(readBasicProfile('other', '28', 'stay_healthy'), { gender: 'other', age: 28, goal_type: 'stay_healthy' });
  assert.equal(readBasicProfile('', '28', 'stay_healthy'), null);
  assert.equal(inRange('1000', dailyStepRange), 1000);
  assert.equal(inRange('30001', dailyStepRange), null);
});

test('success responses must match the documented write confirmations', () => {
  assert.doesNotThrow(() => confirmFitnessWrite({ message: 'Body profile updated' }, 'Body profile updated'));
  assert.doesNotThrow(() => confirmFitnessWrite({ success: true, message: 'Profile updated' }, 'Profile updated', true));
  assert.doesNotThrow(() => confirmFitnessWrite({ message: 'Goal set successfully' }, 'Goal set successfully'));
  assert.throws(() => confirmFitnessWrite({ success: false, message: 'Body profile updated' }, 'Body profile updated'), /confirm the save/);
  assert.throws(() => confirmFitnessWrite({ message: 'Profile updated' }, 'Profile updated', true), /confirm the save/);
});
