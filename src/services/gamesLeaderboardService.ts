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

// Initial reference data for Quivio Quiz (Matching mobile app LeaderboardScreen & MPS Global standings)
export const DEFAULT_QUIZ_PLAYERS: QuizPlayer[] = [
  { user_id: 37, name: 'Sakshi Chavan', score: 450, points: 450, streak: 4, total_games: 5 },
  { user_id: 102, name: 'Prajesh kumar', score: 410, points: 410, streak: 3, total_games: 4 },
  { user_id: 103, name: 'Alice', score: 360, points: 360, streak: 2, total_games: 4 },
  { user_id: 104, name: 'Burhan Partapurwala', score: 320, points: 320, streak: 2, total_games: 3 },
  { user_id: 105, name: 'Pooja Suresh Harne', score: 300, points: 300, streak: 1, total_games: 4 },
  { user_id: 106, name: 'Bob', score: 280, points: 280, streak: 0, total_games: 3 },
  { user_id: 107, name: 'Bhagyashree Appasaheb Rodage', score: 250, points: 250, streak: 1, total_games: 3 },
  { user_id: 108, name: 'Shejal Vaman Kamble', score: 210, points: 210, streak: 1, total_games: 2 },
  { user_id: 109, name: 'Vivek Pise', score: 180, points: 180, streak: 0, total_games: 2 },
  { user_id: 110, name: 'Devashish Pal', score: 160, points: 160, streak: 2, total_games: 6 },
  { user_id: 111, name: 'Sanket Sangale', score: 140, points: 140, streak: 1, total_games: 4 },
  { user_id: 112, name: 'Sahil Mujawar', score: 120, points: 120, streak: 0, total_games: 2 },
];

// Initial reference data for Sudoku Challenge
export const DEFAULT_SUDOKU_PLAYERS: SudokuLeaderboardEntry[] = [
  { user_id: 37, username: 'Sakshi Chavan', total_points: 130, total_games: 16, easy_completed: 9, medium_completed: 5, hard_completed: 2, expert_completed: 0 },
  { user_id: 201, username: 'Harshali Chavan', total_points: 125, total_games: 15, easy_completed: 8, medium_completed: 5, hard_completed: 2, expert_completed: 0 },
  { user_id: 202, username: 'Shrinivas Karur', total_points: 110, total_games: 12, easy_completed: 6, medium_completed: 4, hard_completed: 2, expert_completed: 0 },
  { user_id: 203, username: 'Sahil Mujawar', total_points: 95, total_games: 10, easy_completed: 5, medium_completed: 3, hard_completed: 2, expert_completed: 0 },
  { user_id: 204, username: 'Geeta', total_points: 80, total_games: 8, easy_completed: 4, medium_completed: 3, hard_completed: 1, expert_completed: 0 },
  { user_id: 205, username: 'Sandhya Jadhav', total_points: 65, total_games: 7, easy_completed: 4, medium_completed: 2, hard_completed: 1, expert_completed: 0 },
];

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
    if (cached) {
      players = JSON.parse(cached);
    }
  } catch {}

  if (!Array.isArray(players) || players.length === 0) {
    players = [...DEFAULT_QUIZ_PLAYERS];
  }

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
      if (cached) {
        list = JSON.parse(cached);
      }
    } catch {}
    if (!Array.isArray(list) || list.length === 0) {
      list = DEFAULT_QUIZ_PLAYERS.map((p) => ({ ...p }));
    }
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

  return { rank: 1, score: 450, points: 450, bestScore: 450, streak: 4, totalGames: 5 };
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
    if (cached) list = JSON.parse(cached);
  } catch {}

  if (!Array.isArray(list) || list.length === 0) {
    list = DEFAULT_SUDOKU_PLAYERS.map((p) => ({ ...p }));
  }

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
      if (cached) list = JSON.parse(cached);
    } catch {}
    if (!Array.isArray(list) || list.length === 0) {
      list = DEFAULT_SUDOKU_PLAYERS.map((p) => ({ ...p }));
    }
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
