export type MyStats = {
  /** Consecutive UTC days played, including today once finished. */
  streak: number;
  /** Stars earned today (0 when today's board is not finished yet). */
  todayStars: number;
  /** Moves used today, or null when not finished yet. */
  todayMoves: number | null;
  totalSummits: number;
};

export type CommunityStats = {
  hikersToday: number;
  summitsToday: number;
  madeParToday: number;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  /** Server's UTC date (yyyy-mm-dd) — the daily board's seed. */
  date: string;
  me: MyStats;
  community: CommunityStats;
};

export type FinishRequest = {
  moves: number;
  stars: number;
};

export type FinishResponse = {
  type: 'finish';
  /** True when this was the player's first finish of today's board. */
  recorded: boolean;
  me: MyStats;
  community: CommunityStats;
};
