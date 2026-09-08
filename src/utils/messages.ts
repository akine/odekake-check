import { MoodType, MOOD_EMOJI, MOOD_LABEL, ActionType } from '../types';
import type { StreakResult } from './streak';
import { describeMoment, jstPartOfDay } from './time';

// ---------------------------------------------------------------------------
// このボットは「離れているふたりが、今日も元気だよと伝え合う」ためのもの。
// 文言はぜんぶタメ口で、ひとり分の相手に向けて書く。
// 相手の名前は LINE のプロフィールから実行時に取る。ここには誰の名前も書かない。
// ---------------------------------------------------------------------------

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** 相手の呼び名。名前が取れなければ当たり障りのない言い方に落とす */
export function partnerName(displayName: string | null | undefined): string {
  const trimmed = displayName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'あの人';
}

// --- 報告したとき -----------------------------------------------------------

const WENT_OUT_MESSAGES = [
  'おでかけ中だね 🚶\nいってらっしゃい。',
  '外に出たんだ ☀️\n気をつけてね。',
  'おでかけ記録した 🌿\nいい一日になりますように。',
  'そとの空気、いいよね 🍃',
];

const STAYED_HOME_MESSAGES = [
  'おうちの日だね ☕\nゆっくりして。',
  'おうちにいるって記録した 🏠',
  '今日はのんびりだ 🛋\n無理しないでね。',
  'おうち時間もいいよね 📚',
];

const STREAK_MILESTONE_MESSAGES: Record<number, string> = {
  3: '🎊 3日つづいた！',
  7: '🏆 1週間、毎日つながってる。',
  14: '🌟 2週間つづいた！',
  30: '👑 1ヶ月つづいた。すごいね。',
  50: '✨ 50日。ちゃんと積み上がってる。',
  100: '💎 100日つづいた！',
  365: '🎆 1年、毎日。おめでとう。',
};

const ALREADY_REPORTED_MESSAGES = [
  '今日はもう聞いてるよ 😊\nでも、また教えてくれてうれしい。',
  'うん、今日の分は届いてる ✅',
];

/** 報告したときの返事 */
export function getReportMessage(
  actionType: ActionType,
  streak: StreakResult
): string {
  if (streak.sameDay) {
    return pickRandom(ALREADY_REPORTED_MESSAGES);
  }

  const base =
    actionType === 'went_out'
      ? pickRandom(WENT_OUT_MESSAGES)
      : pickRandom(STAYED_HOME_MESSAGES);

  if (streak.milestone && STREAK_MILESTONE_MESSAGES[streak.milestone]) {
    return `${base}\n\n${STREAK_MILESTONE_MESSAGES[streak.milestone]}`;
  }

  return base;
}

// --- 気持ちを送る -----------------------------------------------------------

const ASK_MOOD_MESSAGES = [
  'いまの気持ち、送っとく？ 💌',
  'ひとことだけ、届けてみる？ 💌',
  'いまどんな気分？ 💌',
];

/** 気持ちを聞くときの一文（相手の名前があれば添える） */
export function getAskMoodMessage(partnerDisplayName?: string | null): string {
  const base = pickRandom(ASK_MOOD_MESSAGES);
  if (!partnerDisplayName) return base;
  return `${base}\n${partnerName(partnerDisplayName)}に届くよ。`;
}

/** 気持ちを送ったあとの確認 */
export function getMoodSentMessage(
  mood: MoodType,
  partnerDisplayName: string | null
): string {
  return `${MOOD_EMOJI[mood]}「${MOOD_LABEL[mood]}」を${partnerName(
    partnerDisplayName
  )}に送った。`;
}

/** 気持ちが届いたとき */
export function getMoodReceivedMessage(
  senderDisplayName: string | null,
  mood: MoodType,
  isReply: boolean = false
): string {
  const name = partnerName(senderDisplayName);
  const head = isReply
    ? `💌 ${name}から返事がきた`
    : `💌 ${name}から気持ちが届いた`;
  return `${head}\n\n${MOOD_EMOJI[mood]}「${MOOD_LABEL[mood]}」`;
}

/** 気持ちが届いたあとに返信をうながす一文 */
export function getReplyPromptMessage(): string {
  return '\n\n返してあげよう 👇';
}

// --- 相手のようすを見る（「どう？」） ---------------------------------------

export interface PartnerSnapshot {
  displayName: string | null;
  lastActiveAt: Date;
  lastAction: ActionType | null;
  streakCount: number;
  /** 自分あてに最後に届いた気持ち */
  latestMood: { mood: MoodType; at: Date } | null;
  /** 自分が最後に送った気持ち */
  myLatestMood: { mood: MoodType; at: Date } | null;
  myStreakCount: number;
}

const ACTION_LABEL: Record<ActionType, string> = {
  went_out: 'おでかけ 🚶',
  stayed_home: 'おうち 🏠',
};

/** 「どう？」への返事。距離があるぶん、いつだったかを言葉で出す */
export function getStatusMessage(
  snapshot: PartnerSnapshot,
  now: Date = new Date()
): string {
  const name = partnerName(snapshot.displayName);
  const lines: string[] = [`${name}のようす`, ''];

  const when = describeMoment(snapshot.lastActiveAt, now);
  const what = snapshot.lastAction ? ACTION_LABEL[snapshot.lastAction] : null;
  lines.push(what ? `🕐 ${when} に ${what}` : `🕐 最後の報告は ${when}`);

  if (snapshot.latestMood) {
    lines.push(
      `${MOOD_EMOJI[snapshot.latestMood.mood]}「${
        MOOD_LABEL[snapshot.latestMood.mood]
      }」が ${describeMoment(snapshot.latestMood.at, now)}`
    );
  } else {
    lines.push('💌 気持ちはまだ届いてない');
  }

  if (snapshot.myLatestMood) {
    lines.push(
      `↩️ こっちから送ったのは ${describeMoment(snapshot.myLatestMood.at, now)}`
    );
  }

  lines.push('');
  lines.push(
    `🔥 ${name} ${snapshot.streakCount}日 ／ じぶん ${snapshot.myStreakCount}日`
  );
  lines.push('');
  lines.push(getStatusNudge(snapshot, now));

  return lines.join('\n');
}

/** ようすを見たあとの一押し */
function getStatusNudge(snapshot: PartnerSnapshot, now: Date): string {
  const hoursSince =
    (now.getTime() - snapshot.lastActiveAt.getTime()) / (1000 * 60 * 60);

  if (hoursSince >= 48) {
    return 'しばらく声が聞けてないね。こっちから送ってみる？';
  }
  if (snapshot.latestMood && !snapshot.myLatestMood) {
    return 'まだ返してないよ。ひとこと送ろう 👇';
  }
  if (
    snapshot.latestMood &&
    snapshot.myLatestMood &&
    snapshot.myLatestMood.at < snapshot.latestMood.at
  ) {
    return 'あっちのほうが新しい。返してあげよう 👇';
  }
  return 'いまの気持ちも送っとく？ 👇';
}

/** 相手がまだ報告していないとき */
export function getStatusNoActivityMessage(displayName: string | null): string {
  return `${partnerName(
    displayName
  )}はまだ一度も報告してないみたい。\n「今日どう？」って送ってみたら？`;
}

// --- そっと思い出させる（cron） ---------------------------------------------

const REMINDER_24H_MESSAGES = [
  '昨日から報告がないよ。\n下のボタンで、今日のこと教えて。',
  'ひとことだけ、送ってみない？\n待ってる人がいるよ 💌',
  '今日はどんな日だった？\n下のボタンでどうぞ 👇',
];

export function getReminder24hMessage(now: Date = new Date()): string {
  const part = jstPartOfDay(now);
  const greeting =
    part === '朝' ? 'おはよう ☀️\n' : part === '夜' ? 'おつかれさま 🌙\n' : '';
  return greeting + pickRandom(REMINDER_24H_MESSAGES);
}

/** 2日あいたときに本人へ。責める言い方はしない */
export function getQuiet48hMessage(): string {
  return [
    '2日、ここが静かだったよ。',
    '',
    'いそがしいだけならそれでいい。',
    'でも、ひとことだけでも届いたらうれしい人がいるよ 💌',
    '',
    '下のボタンでどうぞ 👇',
  ].join('\n');
}

/** 2日あいたときに相手へ。「アラート」ではなく「声かけてみたら」 */
export function getQuiet48hPartnerMessage(displayName: string | null): string {
  return [
    `${partnerName(displayName)}から2日、報告がきてないよ。`,
    '',
    'たぶん、ばたばたしてるだけ。',
    'よかったら、こっちから声かけてみて 💌',
  ].join('\n');
}

// --- ペア登録 ---------------------------------------------------------------

export function getWelcomeMessage(): string {
  return [
    'ようこそ 🌿',
    '',
    '離れていても、今日も元気だよって伝え合うための場所。',
    '',
    '下のボタンで今日のことを送ると、相手に届く。',
    '',
    'まずは「ペア」と送って、',
    '出てきたコードを相手に伝えてね。',
  ].join('\n');
}

export function getPairingCodeMessage(code: string): string {
  return [
    '🔗 ペア登録コード',
    '',
    `【 ${code} 】`,
    '',
    'このコードを相手に伝えてね。',
    '相手はこのボットを友だち追加して',
    `「ペア ${code}」`,
    'と送るだけ。',
    '',
    '（24時間で使えなくなるよ）',
  ].join('\n');
}

export function getPairingDoneMessage(displayName: string | null): string {
  return [
    `✅ ${partnerName(displayName)}とつながった。`,
    '',
    'これで、送った気持ちがおたがいに届くよ。',
    '',
    '「どう？」と送ると、相手のようすが見られる。',
  ].join('\n');
}

export function getPairingCodeInvalidMessage(): string {
  return [
    'コードの形が違うみたい。',
    '',
    '例：ペア ABC23XYZ',
    '（英数字8文字）',
  ].join('\n');
}

export function getPairingCodeNotFoundMessage(): string {
  return [
    'そのコード、見つからなかった。',
    '',
    '・24時間たって期限が切れた',
    '・打ち間違い',
    '・もう使われた',
    '',
    'のどれかかも。もう一度出してもらってね。',
  ].join('\n');
}

export function getPairingSelfMessage(): string {
  return '自分とはペアになれないよ 😅';
}

export function getPairingTakenMessage(): string {
  return 'その人はもう別の相手とつながってるみたい。';
}

/** 相手が未登録のとき */
export function getNoPartnerMessage(): string {
  return [
    'まだ相手が登録されてないよ。',
    '',
    '「ペア」と送ると、コードが出てくる。',
    'それを相手に伝えてね。',
  ].join('\n');
}

/** 何を言われたかわからないとき */
export function getFallbackMessage(): string {
  return [
    '下のボタンから送れるよ 👇',
    '',
    '・「どう？」… 相手のようす',
    '・「ペア」… ペア登録コード',
  ].join('\n');
}
