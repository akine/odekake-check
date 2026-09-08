import { describe, it, expect } from 'vitest';
import {
  getReportMessage,
  getStatusMessage,
  getMoodSentMessage,
  getMoodReceivedMessage,
  getQuiet48hMessage,
  getQuiet48hPartnerMessage,
  getWelcomeMessage,
  getPairingCodeMessage,
  getPairingDoneMessage,
  getNoPartnerMessage,
  getFallbackMessage,
  getReminder24hMessage,
  getAskMoodMessage,
  getStatusNoActivityMessage,
  partnerName,
  type PartnerSnapshot,
} from '../src/utils/messages';
import type { StreakResult } from '../src/utils/streak';

const jst = (iso: string) => new Date(`${iso}+09:00`);

const streak = (over: Partial<StreakResult> = {}): StreakResult => ({
  streak: 5,
  sameDay: false,
  milestone: null,
  ...over,
});

// 高齢者向け安否確認だったころの語彙。ひとつでも残っていたら作り直し漏れ。
const LEGACY_WORDS = [
  '安否',
  '高齢',
  '緊急',
  '見守り',
  'ご家族',
  '家族に',
  'アラート',
  '反応がありません',
];

function allMessages(): string[] {
  const snapshot: PartnerSnapshot = {
    displayName: 'あいて',
    lastActiveAt: jst('2026-09-08T14:02:00'),
    lastAction: 'went_out',
    streakCount: 12,
    latestMood: { mood: 'love', at: jst('2026-09-08T14:03:00') },
    myLatestMood: { mood: 'good', at: jst('2026-09-07T20:00:00') },
    myStreakCount: 9,
  };

  return [
    getReportMessage('went_out', streak()),
    getReportMessage('stayed_home', streak()),
    getReportMessage('went_out', streak({ sameDay: true })),
    getReportMessage('went_out', streak({ streak: 7, milestone: 7 })),
    getStatusMessage(snapshot, jst('2026-09-08T20:00:00')),
    getStatusNoActivityMessage('あいて'),
    getMoodSentMessage('love', 'あいて'),
    getMoodReceivedMessage('あいて', 'miss'),
    getMoodReceivedMessage('あいて', 'miss', true),
    getQuiet48hMessage(),
    getQuiet48hPartnerMessage('あいて'),
    getWelcomeMessage(),
    getPairingCodeMessage('ABC23XYZ'),
    getPairingDoneMessage('あいて'),
    getNoPartnerMessage(),
    getFallbackMessage(),
    getReminder24hMessage(jst('2026-09-08T09:00:00')),
    getAskMoodMessage('あいて'),
  ];
}

describe('文言の作り直し', () => {
  it('安否確認アプリだったころの言葉が残っていない', () => {
    // ランダム選択があるので何度か回す
    for (let i = 0; i < 50; i++) {
      for (const message of allMessages()) {
        for (const word of LEGACY_WORDS) {
          expect(message, `"${word}" が残っている: ${message}`).not.toContain(word);
        }
      }
    }
  });

  it('文言に人名を焼き込んでいない（名前は実行時に受け取る）', () => {
    for (const message of allMessages()) {
      expect(message.includes('あいて') || !message.includes('さん')).toBe(true);
    }
  });
});

describe('partnerName', () => {
  it('名前がなければ当たり障りのない呼び方にする', () => {
    expect(partnerName(null)).toBe('あの人');
    expect(partnerName('   ')).toBe('あの人');
    expect(partnerName('あいて')).toBe('あいて');
  });
});

describe('getReportMessage', () => {
  it('同じ日の2回目は「もう聞いてる」と返す', () => {
    const message = getReportMessage('went_out', streak({ sameDay: true }));
    expect(message).toMatch(/今日/);
  });

  it('節目のときだけ祝いを足す', () => {
    expect(getReportMessage('went_out', streak({ streak: 7, milestone: 7 }))).toContain(
      '1週間'
    );
    expect(getReportMessage('went_out', streak({ streak: 8 }))).not.toContain('1週間');
  });
});

describe('getStatusMessage', () => {
  const base: PartnerSnapshot = {
    displayName: 'あいて',
    lastActiveAt: jst('2026-09-08T14:02:00'),
    lastAction: 'went_out',
    streakCount: 12,
    latestMood: null,
    myLatestMood: null,
    myStreakCount: 9,
  };
  const now = jst('2026-09-08T20:00:00');

  it('最終報告を色ではなく経過時間で見せる', () => {
    const message = getStatusMessage(base, now);
    expect(message).toContain('今日の昼 14:02');
    expect(message).toContain('おでかけ');
    expect(message).not.toMatch(/green|yellow|red|🟢|🟡|🔴/);
  });

  it('ふたりの連続日数を並べる', () => {
    expect(getStatusMessage(base, now)).toContain('12日');
    expect(getStatusMessage(base, now)).toContain('9日');
  });

  it('気持ちが届いていなければそう言う', () => {
    expect(getStatusMessage(base, now)).toContain('まだ届いてない');
  });

  it('もらったまま返していなければ返信をうながす', () => {
    const message = getStatusMessage(
      { ...base, latestMood: { mood: 'love', at: jst('2026-09-08T14:03:00') } },
      now
    );
    expect(message).toContain('まだ返してない');
  });

  it('相手の気持ちのほうが新しければ返信をうながす', () => {
    const message = getStatusMessage(
      {
        ...base,
        latestMood: { mood: 'love', at: jst('2026-09-08T14:03:00') },
        myLatestMood: { mood: 'good', at: jst('2026-09-07T20:00:00') },
      },
      now
    );
    expect(message).toContain('返してあげよう');
  });

  it('2日あいていたらこちらから送るよう促す', () => {
    const message = getStatusMessage(
      { ...base, lastActiveAt: jst('2026-09-05T14:00:00') },
      now
    );
    expect(message).toContain('こっちから送ってみる？');
  });
});
