import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { beforeEach, test } from 'node:test';

// Runs the real Games leaderboard service with a storage stand-in. The quiz/sudoku API modules
// only provide types to it, so they are replaced with empty stand-ins.
function sourceUrl(path, imports = {}) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const [name, url] of Object.entries(imports)) source = source.replaceAll(`'${name}'`, JSON.stringify(url));
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64');
}
const typeOnly = 'data:text/javascript,export const QuizPlayer = undefined; export const SudokuLeaderboardEntry = undefined;';
const keysUrl = sourceUrl('../src/utils/employeeKeys.ts');
const games = await import(sourceUrl('../src/services/gamesLeaderboardService.ts', {
  '../api/quizApi': typeOnly, '../api/sudokuApi': typeOnly, '../utils/employeeKeys': keysUrl,
}));
const { employeeStorageKey, verifiedEmployeeId } = await import(keysUrl);

function storage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key), keys: () => [...items.keys()],
  };
}
beforeEach(() => {
  globalThis.localStorage = storage();
  globalThis.window = new EventTarget();
  globalThis.CustomEvent ??= class extends Event { constructor(type, init) { super(type); this.detail = init?.detail; } };
});

test('the employee id comes only from the profile, and storage keys never contain it', () => {
  assert.equal(verifiedEmployeeId({ user_id: 17 }), '17');
  assert.equal(verifiedEmployeeId({ id: '18' }), '18');
  for (const profile of [null, undefined, {}, { name: 'Employee A', email: 'a@example.test' }, { id: '' }, { id: null }]) {
    assert.equal(verifiedEmployeeId(profile), null);
  }
  const key = employeeStorageKey('rp_saved_for_later_v2_', '17');
  assert.ok(key.startsWith('rp_saved_for_later_v2_') && !key.endsWith('17'));
  assert.notEqual(key, employeeStorageKey('rp_saved_for_later_v2_', '18'));
  assert.equal(key, employeeStorageKey('rp_saved_for_later_v2_', '17'));
});

test('without a verified employee id nothing is recorded or shown for anyone', () => {
  assert.equal(games.recordQuizGameScore('Employee A', undefined, 5), null);
  assert.equal(games.recordSudokuGameScore('Employee A', null, 6), null);
  assert.equal(games.getDynamicQuizUserStats([{ user_id: 37, name: 'Employee A', score: 1, total_games: 1 }], 'Employee A', undefined), null);
  assert.equal(games.getStoredQuizUserStats(undefined), null);
  assert.deepEqual(localStorage.keys(), []);
  // The merged leaderboard still loads, without any personal entry.
  const merged = games.getMergedQuizLeaderboard([{ user_id: 5, name: 'Colleague', score: 3, total_games: 1 }], 'Employee A', undefined);
  assert.deepEqual(merged.map((p) => p.user_id), [5]);
});

test('scores are recorded for the verified employee and never seen by another employee', () => {
  const recorded = games.recordQuizGameScore('Employee A', 17, 50);
  assert.equal(typeof recorded.points, 'number');
  games.recordSudokuGameScore('Employee A', 17, 6);
  assert.ok(localStorage.keys().every((key) => /_v2_/.test(key) && !key.endsWith('17')));
  assert.ok(games.getStoredQuizUserStats(17));
  assert.equal(games.getStoredQuizUserStats(18), null);
  const forB = games.getMergedQuizLeaderboard(undefined, 'Employee B', 18);
  assert.ok(forB.every((p) => p.user_id !== 17), 'Employee B does not see Employee A’s local entry');
  const sudokuForB = games.getMergedSudokuLeaderboard(undefined, 'Employee B', 18);
  assert.ok(sudokuForB.every((p) => p.user_id !== 17));
  assert.ok(games.getMergedQuizLeaderboard(undefined, 'Employee A', 17).some((p) => p.user_id === 17));
});

test('sample players saved by older versions are dropped, and no players are invented', () => {
  assert.deepEqual(games.getMergedQuizLeaderboard(undefined, '', undefined), []);
  assert.deepEqual(games.getMergedSudokuLeaderboard(undefined, 'Employee A', 17), []);
  assert.equal(games.getDynamicQuizUserStats([], 'Employee A', 17), null);
  const own = { user_id: 17, name: 'Employee A', username: 'Employee A', score: 5, total_points: 5, total_games: 1 };
  const sample = { user_id: 900, name: 'Sample', username: 'Sample', score: 400, total_points: 400, total_games: 9 };
  for (const base of ['rp_quiz_dynamic_leaderboard_v2_', 'rp_sudoku_dynamic_leaderboard_v2_']) {
    localStorage.setItem(employeeStorageKey(base, '17'), JSON.stringify([sample, own]));
  }
  assert.deepEqual(games.getMergedQuizLeaderboard(undefined, 'Employee A', 17).map((p) => p.user_id), [17]);
  assert.deepEqual(games.getMergedSudokuLeaderboard(undefined, 'Employee A', 17).map((p) => p.user_id), [17]);
  games.recordQuizGameScore('Employee A', 17, 5);
  games.recordSudokuGameScore('Employee A', 17, 5);
  assert.ok(localStorage.keys().every((key) => !localStorage.getItem(key).includes('Sample')));
});

test('old shared keys are not read', () => {
  localStorage.setItem('rp_quiz_user_stats', JSON.stringify({ points: 9999, score: 9999, streak: 9, totalGames: 99 }));
  localStorage.setItem('rp_quiz_dynamic_leaderboard', JSON.stringify([{ user_id: 99, name: 'Shared', score: 9999, total_games: 1 }]));
  assert.equal(games.getStoredQuizUserStats(17), null);
  assert.ok(games.getMergedQuizLeaderboard(undefined, 'Employee A', 17).every((p) => p.user_id !== 99));
});

test('a same-named colleague is never matched as the current employee', () => {
  assert.equal(games.isPlayerMatch({ user_id: 101, name: 'Sakshi Chavan' }, 'Sakshi Chavan', 17), false);
  assert.equal(games.isPlayerMatch({ user_id: 17, name: 'Someone' }, 'Employee A', 17), true);
  assert.equal(games.isPlayerMatch({ name: 'Employee A' }, 'Employee A', 17), true);
  assert.equal(games.isPlayerMatch({ user_id: 101, name: 'Employee A' }, 'Employee A', undefined), false);
  assert.equal(games.isPlayerMatch({ name: 'Employee A' }, '', 17), false);
});
