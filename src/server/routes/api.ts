import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  CommunityStats,
  FinishRequest,
  FinishResponse,
  InitResponse,
  MyStats,
} from '../../shared/api';
import { dailyBoard, starsFor, todayKey } from '../../shared/detour';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type StoredPlayer = {
  lastPlayed: string | null;
  streak: number;
  totalSummits: number;
  todayStars: number;
  todayMoves: number | null;
};

const playerKey = (username: string) => `player:${username}`;
const communityKey = (date: string) => `community:${date}`;

const readPlayer = async (username: string, date: string): Promise<StoredPlayer> => {
  const raw = await redis.hGetAll(playerKey(username));
  const lastPlayed = raw['lastPlayed'] ?? null;
  // "Today" fields only count when the stored day is actually today.
  const isToday = lastPlayed === date;
  return {
    lastPlayed,
    streak: raw['streak'] ? parseInt(raw['streak']) : 0,
    totalSummits: raw['totalSummits'] ? parseInt(raw['totalSummits']) : 0,
    todayStars: isToday && raw['todayStars'] ? parseInt(raw['todayStars']) : 0,
    todayMoves: isToday && raw['todayMoves'] ? parseInt(raw['todayMoves']) : null,
  };
};

const readCommunity = async (date: string): Promise<CommunityStats> => {
  const raw = await redis.hGetAll(communityKey(date));
  return {
    hikersToday: raw['hikers'] ? parseInt(raw['hikers']) : 0,
    summitsToday: raw['summits'] ? parseInt(raw['summits']) : 0,
    madeParToday: raw['madePar'] ? parseInt(raw['madePar']) : 0,
  };
};

const toMyStats = (p: StoredPlayer): MyStats => ({
  streak: p.streak,
  todayStars: p.todayStars,
  todayMoves: p.todayMoves,
  totalSummits: p.totalSummits,
});

const yesterdayKey = (date: string): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required but missing from context' },
      400
    );
  }
  const date = todayKey();
  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const [me, community] = await Promise.all([
      readPlayer(username, date),
      readCommunity(date),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      username,
      date,
      me: toMyStats(me),
      community,
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Initialization failed' },
      400
    );
  }
});

api.post('/finish', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required' },
      400
    );
  }
  const body = await c.req.json<FinishRequest>();
  const date = todayKey();
  const board = dailyBoard(date);
  // Never trust the client's numbers: clamp moves and recompute stars from
  // the same deterministic board the client played.
  const moves = Math.max(board.par, Math.floor(body.moves) || board.par);
  const stars = starsFor(moves, board.par);

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const player = await readPlayer(username, date);

    if (player.lastPlayed === date && player.todayMoves !== null) {
      // Already recorded today — the daily attempt counts once.
      const community = await readCommunity(date);
      return c.json<FinishResponse>({
        type: 'finish',
        recorded: false,
        me: toMyStats(player),
        community,
      });
    }

    const streak =
      player.lastPlayed === yesterdayKey(date) ? player.streak + 1 : 1;
    const updated: StoredPlayer = {
      lastPlayed: date,
      streak,
      totalSummits: player.totalSummits + 1,
      todayStars: stars,
      todayMoves: moves,
    };
    await redis.hSet(playerKey(username), {
      lastPlayed: date,
      streak: String(streak),
      totalSummits: String(updated.totalSummits),
      todayStars: String(stars),
      todayMoves: String(moves),
    });
    await redis.hIncrBy(communityKey(date), 'summits', 1);
    if (stars === 3) {
      await redis.hIncrBy(communityKey(date), 'madePar', 1);
    }
    const community = await readCommunity(date);
    return c.json<FinishResponse>({
      type: 'finish',
      recorded: true,
      me: toMyStats(updated),
      community,
    });
  } catch (error) {
    console.error(`API Finish Error for post ${postId}:`, error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Could not record your result' },
      400
    );
  }
});
