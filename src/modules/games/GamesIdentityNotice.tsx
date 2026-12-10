// Shown when the signed-in employee's profile id has not been confirmed by the backend. Games stay
// playable, but no score is saved or highlighted for anyone until the profile loads.
export const UNAVAILABLE_GAME_STATS = {
  rank: '—', score: '—', points: '—', streak: '—', bestScore: '—', totalGames: '—', games: '—',
} as const;

export default function GamesIdentityNotice() {
  return (
    <p role="status"
      className="fixed top-3 left-1/2 z-[60] w-[min(92vw,520px)] -translate-x-1/2 rounded-xl border border-amber-300/40 bg-[#1b1406]/95 px-4 py-2.5 text-center text-xs font-semibold text-amber-200 shadow-lg">
      We couldn’t confirm your employee profile, so your scores aren’t shown or saved right now. Refresh the page to try again.
    </p>
  );
}
