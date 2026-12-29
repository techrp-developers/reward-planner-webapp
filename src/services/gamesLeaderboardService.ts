// src/services/gamesLeaderboardService.ts
// Synchronized, reactive game score and leaderboard persistence service for Quivio Quiz & Sudoku Challenge
import { QuizPlayer } from '../api/quizApi';
import { SudokuLeaderboardEntry } from '../api/sudokuApi';
import { employeeStorageKey } from '../utils/employeeKeys';

// Local game data belongs to one employee. Every key is per employee (a hash of the verified id),
// and nothing personal is read or written without a verified employee id: there is no fallback
// id or name, so one employee's scores are never shown as, or saved for, another employee.
// The old shared keys (rp_quiz_user_stats, rp_quiz_dynamic_leaderboard, rp_sudoku_user_stats,
// rp_sudoku_dynamic_leaderboard) are no longer read.
const STORAGE_KEYS = {
  QUIZ_USER_STATS: 'rp_quiz_user_stats_v2_',
  QUIZ_DYNAMIC_LEADERBOARD: 'rp_quiz_dynamic_leaderboard_v2_',
  SUDOKU_USER_STATS: 'rp_sudoku_user_stats_v2_',
  SUDOKU_DYNAMIC_LEADERBOARD: 'rp_sudoku_dynamic_leaderboard_v2_',
};

/** A positive employee id, or null. */
export const employeeIdOf = (userId?: number | string | null): number | null => {
  const id = Number(userId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const keyFor = (base: string, userId: number) => employeeStorageKey(base, String(userId));

export const QUIZ_LEADERBOARD_CHANGED_EVENT = 'rp_quiz_leaderboard_changed';
export const SUDOKU_LEADERBOARD_CHANGED_EVENT = 'rp_sudoku_leaderboard_changed';

export interface QuizUserStats {
  score: number;
  points: number;
  bestScore: number;
  streak: number;
  totalGames: number;
  lastPlayed: number;
}

export interface SudokuUserStats {
  totalPoints: number;
  totalGames: number;
  lastPlayed: number;
}

// This device only knows this employee's own score. Older versions also saved sample players here; they are dropped.
const ownEntries = <T extends { user_id?: number | string }>(raw: string | null, userId: number): T[] => {
  const list = raw ? JSON.parse(raw) : [];
  return Array.isArray(list) ? list.filter((p) => String(p?.user_id) === String(userId)) : [];
};

/**
 * Checks if a player matches the given identifiers
 */
export const isPlayerMatch = (
  player: { user_id?: number | string; name?: string; username?: string },
  playerName?: string,
  userId?: number | string
): boolean => {
  // Without a verified employee nobody is "you".
  if (!userId) return false;
  if (player.user_id) {
    // Both sides carry an id: never fall back to the name, which another employee may share.
    return String(player.user_id) === String(userId);
  }
  // Only entries without any id (older local entries) are matched by name.
  const targetName = (playerName || '').trim().toLowerCase();
  if (!targetName) return false;
  const pName = (player.name || player.username || '').trim().toLowerCase();
  return pName === targetName;
};

/**
 * Retrieves the stored Quiz stats for the current player
 */
export const getStoredQuizUserStats = (userId?: number | string | null): QuizUserStats | null => {
  const id = employeeIdOf(userId);
  if (!id) return null;
  try {
    const raw = localStorage.getItem(keyFor(STORAGE_KEYS.QUIZ_USER_STATS, id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/**
 * Records a completed Quiz Game score, updating the player's stats and dynamic leaderboard
 */
export const recordQuizGameScore = (
  playerName: string,
  userId: number | string | undefined,
  scoreEarned: number
): { rank: number; score: number; points: number; bestScore: number; streak: number; totalGames: number } | null => {
  const cleanName = (playerName || '').trim();
  const validUserId = employeeIdOf(userId);
  // Without a verified employee the score is not recorded for anyone.
  if (!validUserId) return null;

  // 1. Update personal stats
  const prevStats = getStoredQuizUserStats(validUserId);
  const totalGames = (prevStats?.totalGames || 5) + 1;
  const prevPoints = prevStats?.points ?? prevStats?.score ?? 450;
  // Calculate points gained: in mobile, each quiz grants points (e.g. +20 to +100 PTS)
  const pointsAwarded = scoreEarned > 15 ? scoreEarned : Math.max(20, scoreEarned * 20);
  const newPoints = prevPoints + pointsAwarded;
  const bestScore = Math.max(prevStats?.bestScore || 0, newPoints);
  const newStreak = (prevStats?.streak ?? 4) + (scoreEarned > 0 ? 1 : 0);

  const currentStats: QuizUserStats = {
    score: newPoints,
    points: newPoints,
    bestScore,
    streak: newStreak,
    totalGames,
    lastPlayed: Date.now(),
  };

  try {
    localStorage.setItem(keyFor(STORAGE_KEYS.QUIZ_USER_STATS, validUserId), JSON.stringify(currentStats));
  } catch (e) {
    console.warn('Could not save quiz stats to localStorage:', e);
  }

  // 2. Load existing dynamic leaderboard
  let players: QuizPlayer[] = [];
  try {
    const cached = localStorage.getItem(keyFor(STORAGE_KEYS.QUIZ_DYNAMIC_LEADERBOARD, validUserId));
    players = ownEntries<QuizPlayer>(cached, validUserId);
  } catch {}

  // 3. Find and update player in the list
  const idx = players.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
  if (idx !== -1) {
    players[idx] = {
      ...players[idx],
      name: cleanName,
      user_id: validUserId,
      score: newPoints,
      points: newPoints,
      streak: newStreak,
      total_games: totalGames,
    };
  } else {
    players.push({
      user_id: validUserId,
      name: cleanName,
      score: newPoints,
      points: newPoints,
      streak: newStreak,
      total_games: totalGames,
    });
  }

  // 4. Re-sort by points/score DESC, then streak DESC, then total_games DESC, then alphabetical
  players.sort((a, b) => {
    const ptsA = a.points ?? a.score ?? 0;
    const ptsB = b.points ?? b.score ?? 0;
    if (ptsB !== ptsA) return ptsB - ptsA;
    const strA = a.streak ?? 0;
    const strB = b.streak ?? 0;
    if (strB !== strA) return strB - strA;
    if (b.total_games !== a.total_games) return b.total_games - a.total_games;
    return a.name.localeCompare(b.name);
  });

  // 5. Save back to localStorage
  try {
    localStorage.setItem(keyFor(STORAGE_KEYS.QUIZ_DYNAMIC_LEADERBOARD, validUserId), JSON.stringify(players));
  } catch (e) {
    console.warn('Could not save dynamic leaderboard:', e);
  }

  // 6. Find player's new rank (1-indexed)
  const newRankIdx = players.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
  const rank = newRankIdx !== -1 ? newRankIdx + 1 : 1;

  // 7. Dispatch event for instant UI reactive update across tabs/components
  try {
    window.dispatchEvent(
      new CustomEvent(QUIZ_LEADERBOARD_CHANGED_EVENT, {
        detail: { rank, score: newPoints, points: newPoints, bestScore, streak: newStreak, totalGames, players },
      })
    );
  } catch {}

  return { rank, score: newPoints, points: newPoints, bestScore, streak: newStreak, totalGames };
};

/**
 * Returns the merged dynamic Quiz leaderboard, combining backend API results with live player updates
 */
export const getMergedQuizLeaderboard = (
  backendPlayers?: QuizPlayer[],
  playerName?: string,
  userId?: number | string
): QuizPlayer[] => {
  const cleanName = (playerName || '').trim();
  const validUserId = employeeIdOf(userId);
  const userStats = getStoredQuizUserStats(validUserId);

  let list: QuizPlayer[] = [];

  // If backend provided players, start from backend
  if (Array.isArray(backendPlayers) && backendPlayers.length > 0) {
    list = backendPlayers.map((p) => ({
      ...p,
      points: p.points ?? p.score,
      streak: p.streak ?? 0,
    }));
  } else {
    // This employee's cached dynamic leaderboard (none without a verified employee)
    try {
      const cached = validUserId ? localStorage.getItem(keyFor(STORAGE_KEYS.QUIZ_DYNAMIC_LEADERBOARD, validUserId)) : null;
      if (validUserId) list = ownEntries<QuizPlayer>(cached, validUserId);
    } catch {}
  }

  // Ensure current user's latest quiz score and games are merged
  if (userStats && validUserId) {
    const idx = list.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
    if (idx !== -1) {
      list[idx] = {
        ...list[idx],
        score: userStats.points || userStats.score,
        points: userStats.points || userStats.score,
        streak: userStats.streak,
        total_games: Math.max(list[idx].total_games || 0, userStats.totalGames),
      };
    } else {
      list.push({
        user_id: validUserId,
        name: cleanName,
        score: userStats.points || userStats.score,
        points: userStats.points || userStats.score,
        streak: userStats.streak,
        total_games: userStats.totalGames,
      });
    }
  }

  // Sort descending: highest points first
  list.sort((a, b) => {
    const ptsA = a.points ?? a.score ?? 0;
    const ptsB = b.points ?? b.score ?? 0;
    if (ptsB !== ptsA) return ptsB - ptsA;
    const strA = a.streak ?? 0;
    const strB = b.streak ?? 0;
    if (strB !== strA) return strB - strA;
    if (b.total_games !== a.total_games) return b.total_games - a.total_games;
    return a.name.localeCompare(b.name);
  });

  return list;
};

/**
 * Returns current user's dynamic Quiz rank, score, streak, and total games
 */
export const getDynamicQuizUserStats = (
  leaderboard: QuizPlayer[],
  playerName?: string,
  userId?: number | string
): { rank: number; score: number; points: number; bestScore: number; streak: number; totalGames: number } | null => {
  const cleanName = (playerName || '').trim();
  const validUserId = employeeIdOf(userId);
  // Without a verified employee there are no personal stats to show.
  if (!validUserId) return null;
  const stored = getStoredQuizUserStats(validUserId);

  const idx = leaderboard.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
  if (idx !== -1) {
    const player = leaderboard[idx];
    const pts = player.points ?? player.score;
    return {
      rank: idx + 1,
      score: pts,
      points: pts,
      bestScore: stored?.bestScore || pts,
      streak: player.streak ?? stored?.streak ?? 4,
      totalGames: player.total_games,
    };
  }

  if (stored) {
    return {
      rank: 1,
      score: stored.points || stored.score,
      points: stored.points || stored.score,
      bestScore: stored.bestScore,
      streak: stored.streak ?? 4,
      totalGames: stored.totalGames,
    };
  }

  // No score yet: nothing to show.
  return null;
};

/**
 * Records a completed Sudoku Game score, updating the player's stats and dynamic leaderboard
 */
export const recordSudokuGameScore = (
  username: string,
  userId: number | string | undefined,
  pointsEarned: number
): { rank: number; totalPoints: number; totalGames: number } | null => {
  const cleanName = (username || '').trim();
  const validUserId = employeeIdOf(userId);
  // Without a verified employee the score is not recorded for anyone.
  if (!validUserId) return null;

  let list: SudokuLeaderboardEntry[] = [];
  try {
    const cached = localStorage.getItem(keyFor(STORAGE_KEYS.SUDOKU_DYNAMIC_LEADERBOARD, validUserId));
    list = ownEntries<SudokuLeaderboardEntry>(cached, validUserId);
  } catch {}

  const idx = list.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
  let totalPoints = pointsEarned;
  let totalGames = 1;

  if (idx !== -1) {
    totalPoints = (list[idx].total_points || 0) + pointsEarned;
    totalGames = (list[idx].total_games || 0) + 1;
    list[idx] = {
      ...list[idx],
      total_points: totalPoints,
      total_games: totalGames,
      easy_completed: (list[idx].easy_completed || 0) + 1,
    };
  } else {
    list.push({
      user_id: validUserId,
      username: cleanName,
      total_points: totalPoints,
      total_games: totalGames,
      easy_completed: 1,
      medium_completed: 0,
      hard_completed: 0,
      expert_completed: 0,
    });
  }

  list.sort((a, b) => b.total_points - a.total_points || b.total_games - a.total_games);

  try {
    localStorage.setItem(keyFor(STORAGE_KEYS.SUDOKU_DYNAMIC_LEADERBOARD, validUserId), JSON.stringify(list));
    localStorage.setItem(
      keyFor(STORAGE_KEYS.SUDOKU_USER_STATS, validUserId),
      JSON.stringify({ totalPoints, totalGames, lastPlayed: Date.now() })
    );
  } catch {}

  const newRankIdx = list.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
  const rank = newRankIdx !== -1 ? newRankIdx + 1 : 1;

  try {
    window.dispatchEvent(
      new CustomEvent(SUDOKU_LEADERBOARD_CHANGED_EVENT, {
        detail: { rank, totalPoints, totalGames, players: list },
      })
    );
  } catch {}

  return { rank, totalPoints, totalGames };
};

/**
 * Returns the merged dynamic Sudoku leaderboard
 */
export const getMergedSudokuLeaderboard = (
  backendLeaderboard?: SudokuLeaderboardEntry[],
  username?: string,
  userId?: number | string
): SudokuLeaderboardEntry[] => {
  const cleanName = (username || '').trim();
  const validUserId = employeeIdOf(userId);

  let list: SudokuLeaderboardEntry[] = [];
  if (Array.isArray(backendLeaderboard) && backendLeaderboard.length > 0) {
    list = backendLeaderboard.map((p) => ({ ...p }));
  } else {
    try {
      const cached = validUserId ? localStorage.getItem(keyFor(STORAGE_KEYS.SUDOKU_DYNAMIC_LEADERBOARD, validUserId)) : null;
      if (validUserId) list = ownEntries<SudokuLeaderboardEntry>(cached, validUserId);
    } catch {}
  }

  try {
    const rawStats = validUserId ? localStorage.getItem(keyFor(STORAGE_KEYS.SUDOKU_USER_STATS, validUserId)) : null;
    if (rawStats) {
      const stats = JSON.parse(rawStats);
      const idx = list.findIndex((p) => isPlayerMatch(p, cleanName, validUserId));
      if (idx !== -1) {
        list[idx] = {
          ...list[idx],
          total_points: Math.max(list[idx].total_points, stats.totalPoints),
          total_games: Math.max(list[idx].total_games, stats.totalGames),
        };
      }
    }
  } catch {}

  list.sort((a, b) => b.total_points - a.total_points || b.total_games - a.total_games);
  return list;
};
