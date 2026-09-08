import { jstDayIndex } from './time';

// 節目の日数（ここに達したときだけ祝う）
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 365];

export interface StreakResult {
  /** 更新後の連続日数 */
  streak: number;
  /** 同じ日に2回目以降の報告だったか（連続日数は増えない） */
  sameDay: boolean;
  /** 到達した節目。なければ null */
  milestone: number | null;
}

/**
 * 連続日数を計算する。
 *
 * ルール（二人で使うための仕様）:
 * - 「おでかけ」でも「おうち」でも、報告したこと自体をカウントする
 * - 同じ日（JST）に何度報告しても増えない
 * - 昨日報告していれば +1、それ以上あいたら 1 に戻る
 * - 記録済みの数値は決して減らさない（初回だけ 0 → 1 に持ち上げる）
 */
export function computeNextStreak(
  lastActiveAt: Date,
  now: Date,
  currentStreak: number
): StreakResult {
  const lastDay = jstDayIndex(lastActiveAt);
  const today = jstDayIndex(now);

  if (today === lastDay) {
    // 同じ日の報告。連続日数は据え置き（未報告の 0 のときだけ 1 にする）
    const streak = Math.max(currentStreak, 1);
    return {
      streak,
      sameDay: currentStreak >= 1,
      milestone: null,
    };
  }

  const streak = today === lastDay + 1 ? currentStreak + 1 : 1;

  return {
    streak,
    sameDay: false,
    milestone: STREAK_MILESTONES.includes(streak) ? streak : null,
  };
}
