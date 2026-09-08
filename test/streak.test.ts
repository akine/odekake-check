import { describe, it, expect } from 'vitest';
import { computeNextStreak } from '../src/utils/streak';

// JST の 2026-09-08 12:00 は UTC では 03:00
const jst = (iso: string) => new Date(`${iso}+09:00`);

describe('computeNextStreak', () => {
  it('同じ日に2回目を報告しても連続日数は増えない', () => {
    const result = computeNextStreak(
      jst('2026-09-08T09:00:00'),
      jst('2026-09-08T21:00:00'),
      5
    );
    expect(result.streak).toBe(5);
    expect(result.sameDay).toBe(true);
    expect(result.milestone).toBeNull();
  });

  it('日付をまたげば増える（JSTの深夜も同じ日として扱わない）', () => {
    const result = computeNextStreak(
      jst('2026-09-08T23:50:00'),
      jst('2026-09-09T00:10:00'),
      5
    );
    expect(result.streak).toBe(6);
    expect(result.sameDay).toBe(false);
  });

  it('UTCの日付境界では区切らない（JST基準）', () => {
    // どちらも JST では 2026-09-08。UTC だと 09-07 と 09-08 にまたがる
    const result = computeNextStreak(
      jst('2026-09-08T08:00:00'),
      jst('2026-09-08T10:00:00'),
      3
    );
    expect(result.streak).toBe(3);
    expect(result.sameDay).toBe(true);
  });

  it('昨日報告していれば +1', () => {
    const result = computeNextStreak(
      jst('2026-09-07T20:00:00'),
      jst('2026-09-08T08:00:00'),
      9
    );
    expect(result.streak).toBe(10);
  });

  it('2日以上あいたら 1 に戻る', () => {
    const result = computeNextStreak(
      jst('2026-09-05T20:00:00'),
      jst('2026-09-08T08:00:00'),
      30
    );
    expect(result.streak).toBe(1);
  });

  it('はじめての報告は同じ日でも 1 になる（0 のまま止まらない）', () => {
    // プロフィール作成時に last_active_at = now が入るケース
    const now = jst('2026-09-08T10:00:00');
    const result = computeNextStreak(now, now, 0);
    expect(result.streak).toBe(1);
  });

  it('節目に達したときだけ milestone が返る', () => {
    expect(
      computeNextStreak(jst('2026-09-07T10:00:00'), jst('2026-09-08T10:00:00'), 2)
        .milestone
    ).toBe(3);
    expect(
      computeNextStreak(jst('2026-09-07T10:00:00'), jst('2026-09-08T10:00:00'), 3)
        .milestone
    ).toBeNull();
    expect(
      computeNextStreak(jst('2026-09-07T10:00:00'), jst('2026-09-08T10:00:00'), 6)
        .milestone
    ).toBe(7);
  });

  it('同じ日の報告では節目を再通知しない', () => {
    const result = computeNextStreak(
      jst('2026-09-08T09:00:00'),
      jst('2026-09-08T22:00:00'),
      7
    );
    expect(result.milestone).toBeNull();
  });

  it('記録済みの日数を下げない', () => {
    // どんな入力でも、同じ日なら現在値を保つ
    for (const current of [1, 2, 8, 100]) {
      const now = jst('2026-09-08T12:00:00');
      expect(
        computeNextStreak(jst('2026-09-08T01:00:00'), now, current).streak
      ).toBe(current);
    }
  });
});
