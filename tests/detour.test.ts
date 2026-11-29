import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boardNumber,
  cellKey,
  dailyBoard,
  generateBoard,
  resultLine,
  solveBoard,
  starsFor,
} from '../src/shared/detour.ts';

describe('daily board generation', () => {
  test('is deterministic for the same date', () => {
    const a = dailyBoard('2026-12-01');
    const b = dailyBoard('2026-12-01');
    assert.deepEqual(a, b);
  });

  test('differs between dates', () => {
    const a = dailyBoard('2026-12-01');
    const b = dailyBoard('2026-12-02');
    assert.notDeepEqual(a.rocks, b.rocks);
  });

  test('every day of the submission + judging window is solvable and fair', () => {
    for (let d = 11; d <= 30; d++) {
      const key = `2026-11-${String(d).padStart(2, '0')}`;
      const board = dailyBoard(key);
      const par = solveBoard(
        board.size,
        board.start,
        board.goal,
        board.gems,
        new Set(board.rocks)
      );
      assert.equal(par, board.par, `${key} should be solvable at its par`);
      assert.ok(board.par >= (board.size - 1) * 2, `${key} par too small`);
      assert.equal(board.gems.length, 3);
      for (const gem of board.gems) {
        assert.ok(!board.rocks.includes(cellKey(gem)), `${key} gem on a rock`);
      }
    }
    for (let d = 1; d <= 16; d++) {
      const key = `2026-12-${String(d).padStart(2, '0')}`;
      const board = dailyBoard(key);
      const par = solveBoard(
        board.size,
        board.start,
        board.goal,
        board.gems,
        new Set(board.rocks)
      );
      assert.equal(par, board.par, `${key} should be solvable at its par`);
    }
  });

  test('weekend boards are the bigger expedition size', () => {
    // 2026-12-05 is a Saturday, 2026-12-07 is a Monday.
    assert.equal(dailyBoard('2026-12-05').size, 7);
    assert.equal(dailyBoard('2026-12-07').size, 6);
  });

  test('practice boards are solvable too', () => {
    const board = generateBoard('practice-42', 6);
    const par = solveBoard(board.size, board.start, board.goal, board.gems, new Set(board.rocks));
    assert.equal(par, board.par);
  });
});

describe('scoring helpers', () => {
  test('stars reward finishing at or under par', () => {
    assert.equal(starsFor(10, 12), 3);
    assert.equal(starsFor(12, 12), 3);
    assert.equal(starsFor(15, 12), 2);
    assert.equal(starsFor(40, 12), 1);
  });

  test('board numbers count from the hackathon opening day', () => {
    assert.equal(boardNumber('2026-11-11'), 1);
    assert.equal(boardNumber('2026-12-08'), 28);
  });

  test('result line is a compact shareable summary', () => {
    const line = resultLine('2026-11-11', 3, 14, 6);
    assert.ok(line.startsWith('Daily Detour #1'));
    assert.ok(line.includes('⭐⭐⭐'));
    assert.ok(line.includes('🔥6'));
  });
});
