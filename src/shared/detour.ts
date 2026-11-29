/**
 * Daily Detour — deterministic daily path-puzzle engine.
 *
 * Everyone in the world gets the same board on the same UTC date: the board
 * is generated from a seed derived from the date string, so no server-side
 * content pipeline is needed. A board is only accepted when the built-in
 * solver proves it can be completed (all gems collected, then the flag)
 * and the optimal route is neither trivial nor absurdly long.
 */

export type Cell = { x: number; y: number };

export type Board = {
  /** UTC date the board belongs to, e.g. "2026-12-01" (or "practice-<n>"). */
  date: string;
  size: number;
  start: Cell;
  goal: Cell;
  gems: Cell[];
  /** Blocked cells, as "x,y" keys for O(1) lookup. */
  rocks: string[];
  /** Optimal number of steps to collect every gem and reach the flag. */
  par: number;
};

export const cellKey = (c: Cell): string => `${c.x},${c.y}`;

export const sameCell = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;

/** Small, fast, deterministic PRNG (mulberry32). */
export const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Stable string hash (FNV-1a) so a date string becomes a numeric seed. */
export const hashSeed = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

const DIRS: Cell[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

const inBounds = (c: Cell, size: number): boolean =>
  c.x >= 0 && c.y >= 0 && c.x < size && c.y < size;

/**
 * Breadth-first search over (position, collected-gems) state.
 * Returns the optimal number of steps to stand on the goal with every gem
 * collected, or null when the board is impossible.
 */
export const solveBoard = (
  size: number,
  start: Cell,
  goal: Cell,
  gems: Cell[],
  rocks: ReadonlySet<string>
): number | null => {
  const gemIndex = new Map<string, number>();
  gems.forEach((g, i) => gemIndex.set(cellKey(g), i));
  const fullMask = (1 << gems.length) - 1;

  const startMask = fullMask === -1 ? 0 : (gemIndex.get(cellKey(start)) !== undefined ? 1 << gemIndex.get(cellKey(start))! : 0);
  const visited = new Set<string>([`${cellKey(start)}|${startMask}`]);
  let frontier: Array<{ pos: Cell; mask: number }> = [{ pos: start, mask: startMask }];
  let steps = 0;

  while (frontier.length > 0) {
    const next: Array<{ pos: Cell; mask: number }> = [];
    for (const { pos, mask } of frontier) {
      if (sameCell(pos, goal) && mask === fullMask) return steps;
      for (const d of DIRS) {
        const np = { x: pos.x + d.x, y: pos.y + d.y };
        if (!inBounds(np, size) || rocks.has(cellKey(np))) continue;
        let nmask = mask;
        const gi = gemIndex.get(cellKey(np));
        if (gi !== undefined) nmask |= 1 << gi;
        const key = `${cellKey(np)}|${nmask}`;
        if (visited.has(key)) continue;
        visited.add(key);
        next.push({ pos: np, mask: nmask });
      }
    }
    frontier = next;
    steps++;
  }
  return null;
};

const shuffle = <T,>(rand: () => number, arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/**
 * Generate one board from a seed string. Retries internally until the board
 * is provably solvable with a par in the fair range, so callers can trust
 * every returned board.
 */
export const generateBoard = (seedText: string, size: number): Board => {
  for (let attempt = 0; attempt < 500; attempt++) {
    const rand = mulberry32(hashSeed(`${seedText}#${attempt}`));
    const start: Cell = { x: 0, y: size - 1 }; // bottom-left trailhead
    const goal: Cell = { x: size - 1, y: 0 }; // top-right summit

    // Pick gem cells: spread over the board, away from start/goal.
    const candidates: Cell[] = [];
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const c = { x, y };
        if (sameCell(c, start) || sameCell(c, goal)) continue;
        candidates.push(c);
      }
    }
    const gems = shuffle(rand, candidates).slice(0, 3);
    const gemKeys = new Set(gems.map(cellKey));

    // Rocks: block a share of the remaining cells to force detours.
    const rockTarget = Math.round(size * size * 0.22);
    const rockPool = shuffle(
      rand,
      candidates.filter((c) => !gemKeys.has(cellKey(c)))
    );
    const rocks = new Set(rockPool.slice(0, rockTarget).map(cellKey));

    const par = solveBoard(size, start, goal, gems, rocks);
    if (par === null) continue;
    // Fair range: at least the direct distance + a few detours, not a maze.
    const direct = (size - 1) * 2;
    if (par < direct + 2 || par > direct + size + 6) continue;

    return {
      date: seedText,
      size,
      start,
      goal,
      gems,
      rocks: [...rocks],
      par,
    };
  }
  // Extremely defensive fallback: an empty board is always solvable.
  const size2 = size;
  const gems: Cell[] = [
    { x: 1, y: size2 - 1 },
    { x: size2 - 1, y: 1 },
    { x: Math.floor(size2 / 2), y: Math.floor(size2 / 2) },
  ];
  const par = solveBoard(size2, { x: 0, y: size2 - 1 }, { x: size2 - 1, y: 0 }, gems, new Set()) ?? 0;
  return {
    date: seedText,
    size: size2,
    start: { x: 0, y: size2 - 1 },
    goal: { x: size2 - 1, y: 0 },
    gems,
    rocks: [],
    par,
  };
};

/** Today's board seed: the UTC date, so the whole world shares one puzzle. */
export const todayKey = (now = new Date()): string => now.toISOString().slice(0, 10);

/** Board number for display ("Daily Detour #123"), days since launch epoch. */
export const boardNumber = (dateKey: string): number => {
  const epoch = Date.UTC(2026, 10, 11); // hackathon opening day, 11 Nov 2026
  const day = Date.parse(`${dateKey}T00:00:00Z`);
  return Math.max(1, Math.floor((day - epoch) / 86_400_000) + 1);
};

/** Daily board: 6x6 on weekdays, a bigger 7x7 "expedition" on Sat/Sun (UTC). */
export const dailyBoard = (dateKey: string): Board => {
  const dow = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  const size = dow === 0 || dow === 6 ? 7 : 6;
  return generateBoard(dateKey, size);
};

/** Stars for a finished run: at/under par = 3, close = 2, finished = 1. */
export const starsFor = (moves: number, par: number): 1 | 2 | 3 => {
  if (moves <= par) return 3;
  if (moves <= Math.ceil(par * 1.5)) return 2;
  return 1;
};

/** The emoji result line players paste into the comments. */
export const resultLine = (
  dateKey: string,
  stars: number,
  moves: number,
  streak: number
): string => {
  const starText = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
  const streakText = streak > 1 ? ` — streak 🔥${streak}` : '';
  return `Daily Detour #${boardNumber(dateKey)} ${starText} 🧭💎💎💎 ${moves} moves${streakText}`;
};
