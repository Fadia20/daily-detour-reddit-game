import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type { CommunityStats, FinishResponse, InitResponse, MyStats } from '../shared/api';
import {
  boardNumber,
  cellKey,
  dailyBoard,
  generateBoard,
  resultLine,
  sameCell,
  starsFor,
  todayKey,
  type Board,
  type Cell,
} from '../shared/detour';

type Mode = 'daily' | 'practice';

const LOCAL_KEY = 'daily-detour-local-v1';

type LocalStats = {
  lastPlayed: string | null;
  streak: number;
  totalSummits: number;
  todayStars: number;
  todayMoves: number | null;
};

const loadLocal = (): LocalStats => {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (raw) return JSON.parse(raw) as LocalStats;
  } catch {
    // storage unavailable — play without persistence
  }
  return { lastPlayed: null, streak: 0, totalSummits: 0, todayStars: 0, todayMoves: null };
};

const saveLocal = (s: LocalStats) => {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
};

type PlayState = {
  pos: Cell;
  path: Cell[];
  collected: ReadonlySet<string>;
  won: boolean;
};

const freshPlay = (b: Board): PlayState => ({
  pos: b.start,
  path: [b.start],
  collected: new Set<string>(),
  won: false,
});

export const App = () => {
  const [date, setDate] = useState<string>(todayKey());
  const [username, setUsername] = useState<string>('');
  const [me, setMe] = useState<MyStats>(() => {
    const local = loadLocal();
    return local.lastPlayed === todayKey()
      ? {
          streak: local.streak,
          todayStars: local.todayStars,
          todayMoves: local.todayMoves,
          totalSummits: local.totalSummits,
        }
      : { streak: local.streak, todayStars: 0, todayMoves: null, totalSummits: local.totalSummits };
  });
  const [community, setCommunity] = useState<CommunityStats>({ hikersToday: 0, summitsToday: 0, madeParToday: 0 });
  const [online, setOnline] = useState(false);

  const [mode, setMode] = useState<Mode>('daily');
  const [practiceSeed, setPracticeSeed] = useState(1);
  const board: Board = useMemo(
    () => (mode === 'daily' ? dailyBoard(date) : generateBoard(`practice-${practiceSeed}`, 6)),
    [mode, date, practiceSeed]
  );

  // Play state is keyed to the board identity: when the board changes, the
  // state resets during render (React's documented derived-state pattern).
  const boardKey = `${mode}:${board.date}:${board.size}`;
  const [play, setPlay] = useState<{ key: string; state: PlayState }>(() => ({
    key: boardKey,
    state: freshPlay(board),
  }));
  if (play.key !== boardKey) {
    setPlay({ key: boardKey, state: freshPlay(board) });
  }
  const { pos, path, collected, won } = play.state;
  const finishSent = useRef(false);

  const resetBoard = useCallback(
    (b: Board) => {
      finishSent.current = false;
      setPlay({ key: `${mode}:${b.date}:${b.size}`, state: freshPlay(b) });
    },
    [mode]
  );

  // Load server state (streaks + community). Falls back to local-only play
  // when the game is opened outside Reddit (e.g. a plain browser preview).
  useEffect(() => {
    let cancelled = false;
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('init failed'))))
      .then((data: InitResponse) => {
        if (cancelled) return;
        setOnline(true);
        setDate(data.date);
        setUsername(data.username);
        setMe(data.me);
        setCommunity(data.community);
      })
      .catch(() => {
        // Local preview mode: keep the local date and local stats.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const moves = path.length - 1;
  const gemsLeft = board.gems.length - collected.size;
  const rockSet = useMemo(() => new Set(board.rocks), [board]);
  const gemIndex = useMemo(() => {
    const m = new Map<string, number>();
    board.gems.forEach((g, i) => m.set(cellKey(g), i));
    return m;
  }, [board]);

  const recordFinish = useCallback(
    (finalMoves: number) => {
      const stars = starsFor(finalMoves, board.par);
      if (mode === 'practice') return;
      // Local bookkeeping (also the offline fallback).
      const local = loadLocal();
      if (local.lastPlayed !== date) {
        const yesterday = new Date(`${date}T00:00:00Z`);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const yKey = yesterday.toISOString().slice(0, 10);
        const streak = local.lastPlayed === yKey ? local.streak + 1 : 1;
        const updated: LocalStats = {
          lastPlayed: date,
          streak,
          totalSummits: local.totalSummits + 1,
          todayStars: stars,
          todayMoves: finalMoves,
        };
        saveLocal(updated);
        setMe({
          streak: updated.streak,
          todayStars: stars,
          todayMoves: finalMoves,
          totalSummits: updated.totalSummits,
        });
      }
      if (!online || finishSent.current) return;
      finishSent.current = true;
      fetch('/api/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moves: finalMoves, stars }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('finish failed'))))
        .then((data: FinishResponse) => {
          setMe(data.me);
          setCommunity(data.community);
        })
        .catch(() => {
          // Local stats above already reflect the result.
        });
    },
    [board.par, date, mode, online]
  );

  const tryMove = useCallback(
    (target: Cell) => {
      if (won) return;
      const adjacent = Math.abs(target.x - pos.x) + Math.abs(target.y - pos.y) === 1;
      if (!adjacent || rockSet.has(cellKey(target))) return;
      // Stepping back onto the previous tile undoes a step.
      const prev = path[path.length - 2];
      if (prev && sameCell(prev, target)) {
        const newPath = path.slice(0, -1);
        const remaining = new Set<string>();
        for (const step of newPath) {
          if (gemIndex.has(cellKey(step))) remaining.add(cellKey(step));
        }
        setPlay((p) => ({
          key: p.key,
          state: { pos: target, path: newPath, collected: remaining, won: false },
        }));
        return;
      }
      if (path.some((p) => sameCell(p, target))) return;
      const newCollected = new Set(collected);
      if (gemIndex.has(cellKey(target))) newCollected.add(cellKey(target));
      const newPath = [...path, target];
      const finished =
        sameCell(target, board.goal) && newCollected.size === board.gems.length;
      setPlay((p) => ({
        key: p.key,
        state: { pos: target, path: newPath, collected: newCollected, won: finished },
      }));
      if (finished) {
        recordFinish(newPath.length - 1);
      }
    },
    [board.goal, board.gems.length, collected, gemIndex, path, pos, recordFinish, rockSet, won]
  );

  // Arrow-key / WASD hiking for desktop players.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const deltas: Record<string, Cell> = {
        ArrowUp: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
        w: { x: 0, y: -1 },
        s: { x: 0, y: 1 },
        a: { x: -1, y: 0 },
        d: { x: 1, y: 0 },
      };
      const d = deltas[e.key];
      if (d) {
        e.preventDefault();
        tryMove({ x: pos.x + d.x, y: pos.y + d.y });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pos, tryMove]);

  const stars = won ? starsFor(moves, board.par) : 0;
  const madeParPct =
    community.summitsToday > 0
      ? Math.round((community.madeParToday / community.summitsToday) * 100)
      : null;

  const copyResult = async () => {
    const line = resultLine(date, stars, moves, me.streak);
    try {
      await navigator.clipboard.writeText(line);
      showToast('Result copied — paste it in the comments!');
    } catch {
      showToast(line);
    }
  };

  const hint =
    moves === 0
      ? 'Tap a glowing tile (or use arrow keys) to hike. Grab all 3 gems, then reach the flag!'
      : gemsLeft > 0
        ? `${gemsLeft} gem${gemsLeft > 1 ? 's' : ''} still out there…`
        : 'All gems collected — head for the flag! 🚩';

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50 to-orange-100 dark:from-gray-900 dark:to-gray-800 text-gray-900 dark:text-gray-50 flex flex-col items-center px-3 py-4">
      <header className="w-full max-w-[430px] flex items-end justify-between">
        <div>
          <h1 className="text-[26px] leading-7 font-extrabold tracking-tight">
            🧭 Daily Detour{' '}
            <span className="text-orange-600 dark:text-orange-400">
              #{mode === 'daily' ? boardNumber(date) : '∞'}
            </span>
          </h1>
          <p className="text-[13px] text-gray-600 dark:text-gray-300">
            {mode === 'daily'
              ? `${date} · same trail for everyone, worldwide`
              : 'Practice trail · just for fun'}
            {username ? ` · hiking as u/${username}` : ''}
          </p>
        </div>
        <div className="text-right text-[13px] font-semibold">
          {me.streak > 0 && <div>🔥 {me.streak} day streak</div>}
          {me.totalSummits > 0 && (
            <div className="text-gray-500 dark:text-gray-400">{me.totalSummits} summits</div>
          )}
        </div>
      </header>

      <div className="w-full max-w-[430px] mt-3 flex items-center justify-between rounded-2xl bg-white/80 dark:bg-gray-800/80 px-4 py-2 shadow-sm text-[14px] font-medium">
        <span>👣 {moves} moves</span>
        <span>🎯 par {board.par}</span>
        <span>
          💎 {collected.size}/{board.gems.length}
        </span>
        <button
          className="text-orange-700 dark:text-orange-300 font-semibold cursor-pointer"
          onClick={() => resetBoard(board)}
        >
          ↺ Restart
        </button>
      </div>

      {mode === 'daily' && me.todayMoves !== null && !won && (
        <p className="w-full max-w-[430px] mt-2 text-center text-[13px] font-medium text-emerald-700 dark:text-emerald-300">
          ✅ Today's trail already recorded ({me.todayMoves} moves, {me.todayStars}⭐) — replay
          for fun, or try a practice trail below after a run.
        </p>
      )}

      <main className="w-full max-w-[430px] mt-3 rounded-3xl bg-white dark:bg-gray-800 shadow-md p-3">
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${board.size}, minmax(0,1fr))` }}
          role="grid"
          aria-label="Daily Detour trail map"
        >
          {Array.from({ length: board.size * board.size }, (_, i) => {
            const x = i % board.size;
            const y = Math.floor(i / board.size);
            const cell = { x, y };
            const key = cellKey(cell);
            const isRock = rockSet.has(key);
            const isStart = sameCell(cell, board.start);
            const isGoal = sameCell(cell, board.goal);
            const isPlayer = sameCell(cell, pos);
            const gemHere = gemIndex.has(key) && !collected.has(key);
            const onPath = path.some((p) => sameCell(p, cell));
            const reachable =
              !won && Math.abs(x - pos.x) + Math.abs(y - pos.y) === 1 && !isRock;
            let content = '';
            if (isPlayer) content = '🥾';
            else if (isGoal) content = '🚩';
            else if (gemHere) content = '💎';
            else if (isRock) content = '🪨';
            else if (isStart) content = '🏕️';
            return (
              <button
                key={key}
                role="gridcell"
                aria-label={`tile ${x},${y}`}
                onClick={() => tryMove(cell)}
                className={[
                  'aspect-square rounded-xl text-[20px] sm:text-[24px] flex items-center justify-center transition-all select-none',
                  isRock
                    ? 'bg-stone-300 dark:bg-stone-600 cursor-not-allowed'
                    : 'bg-emerald-100 dark:bg-emerald-900/50',
                  onPath && !isPlayer ? 'bg-emerald-300/70 dark:bg-emerald-700/60' : '',
                  isPlayer ? 'bg-amber-300 dark:bg-amber-500 ring-2 ring-amber-600 scale-105' : '',
                  reachable ? 'ring-2 ring-orange-400 cursor-pointer animate-pulse' : 'cursor-default',
                  isGoal ? 'bg-red-100 dark:bg-red-900/50' : '',
                ].join(' ')}
              >
                {content || (onPath ? '·' : '')}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-center text-[14px] text-gray-600 dark:text-gray-300 min-h-[20px]">
          {won ? '🎉 Summit! Trail complete.' : hint}
        </p>
      </main>

      {won && (
        <section className="w-full max-w-[430px] mt-3 rounded-3xl bg-orange-600 text-white shadow-md p-4 text-center">
          <div className="text-[28px]">{'⭐'.repeat(stars)}{'☆'.repeat(3 - stars)}</div>
          <p className="font-bold text-[17px] mt-1">
            {moves} moves · par {board.par}
            {mode === 'daily' && me.streak > 1 ? ` · streak 🔥${me.streak}` : ''}
          </p>
          {mode === 'daily' && community.summitsToday > 0 && (
            <p className="text-[13px] text-orange-100 mt-1">
              {community.summitsToday} hikers summited today
              {madeParPct !== null ? ` · ${madeParPct}% made par` : ''}
            </p>
          )}
          <div className="mt-3 flex gap-2 justify-center flex-wrap">
            {mode === 'daily' && (
              <button
                className="bg-white text-orange-700 font-bold rounded-full px-4 py-2 cursor-pointer"
                onClick={copyResult}
              >
                📋 Copy result for the comments
              </button>
            )}
            <button
              className="bg-orange-800/60 text-white font-semibold rounded-full px-4 py-2 cursor-pointer"
              onClick={() => {
                if (mode === 'daily') {
                  setMode('practice');
                  setPracticeSeed((s) => s + 1);
                } else {
                  setPracticeSeed((s) => s + 1);
                }
              }}
            >
              🎲 Practice trail
            </button>
            {mode === 'practice' && (
              <button
                className="bg-white/20 text-white font-semibold rounded-full px-4 py-2 cursor-pointer"
                onClick={() => setMode('daily')}
              >
                🧭 Back to today's trail
              </button>
            )}
          </div>
          {mode === 'daily' && (
            <p className="text-[12px] text-orange-200 mt-2">
              A brand-new trail opens at midnight UTC. See you tomorrow!
            </p>
          )}
        </section>
      )}

      <footer className="w-full max-w-[430px] mt-3 text-center text-[12px] text-gray-500 dark:text-gray-400">
        One trail a day · step on your last tile to step back · rocks are impassable
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
