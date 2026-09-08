import { describe, it, expect } from 'vitest';
import { jstDayIndex, jstClock, jstPartOfDay, describeMoment } from '../src/utils/time';

const jst = (iso: string) => new Date(`${iso}+09:00`);

describe('jstDayIndex', () => {
  it('JSTで同じ日なら同じ値', () => {
    expect(jstDayIndex(jst('2026-09-08T00:00:00'))).toBe(
      jstDayIndex(jst('2026-09-08T23:59:59'))
    );
  });

  it('JSTで日をまたぐと1つ進む', () => {
    expect(jstDayIndex(jst('2026-09-09T00:00:00'))).toBe(
      jstDayIndex(jst('2026-09-08T00:00:00')) + 1
    );
  });
});

describe('jstClock', () => {
  it('UTC保存の時刻をJSTで表示する', () => {
    expect(jstClock(new Date('2026-09-08T05:02:00Z'))).toBe('14:02');
  });
});

describe('jstPartOfDay', () => {
  it.each([
    ['2026-09-08T03:00:00', '夜中'],
    ['2026-09-08T08:00:00', '朝'],
    ['2026-09-08T12:00:00', '昼'],
    ['2026-09-08T17:00:00', '夕方'],
    ['2026-09-08T21:00:00', '夜'],
  ])('%s は %s', (iso, expected) => {
    expect(jstPartOfDay(jst(iso))).toBe(expected);
  });
});

describe('describeMoment', () => {
  const now = jst('2026-09-08T20:00:00');

  it('直近は分で言う', () => {
    expect(describeMoment(jst('2026-09-08T19:45:00'), now)).toBe('15分前');
    expect(describeMoment(jst('2026-09-08T19:59:40'), now)).toBe('たったいま');
  });

  it('同じ日なら時間帯と時刻', () => {
    expect(describeMoment(jst('2026-09-08T14:02:00'), now)).toBe('今日の昼 14:02');
  });

  it('昨日は「昨日の◯◯」', () => {
    expect(describeMoment(jst('2026-09-07T21:30:00'), now)).toBe('昨日の夜 21:30');
  });

  it('それ以上あいたら日・週・月', () => {
    expect(describeMoment(jst('2026-09-05T10:00:00'), now)).toBe('3日前');
    expect(describeMoment(jst('2026-08-28T10:00:00'), now)).toBe('1週間前');
    expect(describeMoment(jst('2026-07-08T10:00:00'), now)).toBe('2ヶ月前');
  });
});
