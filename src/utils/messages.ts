import { MoodType, MOOD_EMOJI, MOOD_LABEL } from '../types';

// メッセージテンプレート定義

// 外出記録時の褒めメッセージ（ランダムで選択）
const WENT_OUT_MESSAGES = [
  'おでかけ、いいですね！👍\n今日も元気に過ごしてくださいね。',
  '外出記録しました！🌸\n気をつけて行ってらっしゃい。',
  'おでかけですね！☀️\nいい一日になりますように。',
  '外出、えらいです！🎉\n楽しんできてくださいね。',
  'お出かけ記録完了！🚶\n今日も素敵な一日を。',
];

// 連続記録のボーナスメッセージ
const STREAK_MESSAGES: Record<number, string> = {
  3: '\n\n🎊 3日連続おでかけ！すごいです！',
  7: '\n\n🏆 1週間連続おでかけ達成！素晴らしい！',
  14: '\n\n🌟 2週間連続！健康的な生活ですね！',
  30: '\n\n👑 1ヶ月連続おでかけ！最高です！',
};

// 在宅記録時の優しいメッセージ
const STAYED_HOME_MESSAGES = [
  'おうちでゆっくり、大切ですね。☕\nまた明日も教えてくださいね。',
  '今日はおうちの日ですね。🏠\nゆっくり休んでくださいね。',
  'おうち時間も大事です。📚\n体調に気をつけてくださいね。',
  '在宅記録しました。🍵\nのんびり過ごしてくださいね。',
];

// 24時間リマインドメッセージ
const REMINDER_24H_MESSAGE =
  'こんにちは！😊\n\n昨日の報告がまだのようです。\n今日はおでかけしましたか？\n\n下のボタンから教えてくださいね。';

// 48時間緊急確認メッセージ
const EMERGENCY_48H_MESSAGE =
  '⚠️ 確認のお知らせ\n\n2日間ご報告がありません。\n大丈夫ですか？\n\n何かあればお知らせください。\nこのまま反応がない場合、ご家族に連絡します。';

// 友だち追加時のウェルカムメッセージ
const WELCOME_MESSAGE =
  'おでかけチェックへようこそ！🌸\n\n毎日のおでかけや在宅を記録して、\n健康的な生活を続けましょう。\n\n下のボタンをタップして、\n今日の状況を教えてくださいね。';

// ランダムにメッセージを選択
function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// 外出記録時のメッセージを生成
export function getWentOutMessage(streakCount: number): string {
  let message = pickRandom(WENT_OUT_MESSAGES);

  // 連続記録のボーナスメッセージを追加
  if (STREAK_MESSAGES[streakCount]) {
    message += STREAK_MESSAGES[streakCount];
  }

  return message;
}

// 在宅記録時のメッセージを生成
export function getStayedHomeMessage(): string {
  return pickRandom(STAYED_HOME_MESSAGES);
}

// 24時間リマインドメッセージを取得
export function getReminder24hMessage(): string {
  return REMINDER_24H_MESSAGE;
}

// 48時間緊急確認メッセージを取得
export function getEmergency48hMessage(): string {
  return EMERGENCY_48H_MESSAGE;
}

// ウェルカムメッセージを取得
export function getWelcomeMessage(): string {
  return WELCOME_MESSAGE;
}

// 気分を聞くメッセージ
export function getAskMoodMessage(): string {
  return '今日の気分はどうですか？\n家族に伝えますね 💌';
}

// 気分を送った後のメッセージ
export function getMoodSentMessage(mood: MoodType): string {
  return `${MOOD_EMOJI[mood]} 気分を家族に送りました！`;
}

// 気分を受け取った時のメッセージ（家族側）
export function getMoodReceivedMessage(
  senderName: string | null,
  mood: MoodType
): string {
  const name = senderName || 'ご家族';
  return `💌 ${name}さんから気分が届きました\n\n${MOOD_EMOJI[mood]} 「${MOOD_LABEL[mood]}」\n\n気持ちを返してあげましょう！`;
}

// 気分の返事を送った後のメッセージ
export function getMoodReplySentMessage(mood: MoodType): string {
  return `${MOOD_EMOJI[mood]} 気持ちを送りました！`;
}

// 気分の返事を受け取った時のメッセージ（高齢者側）
export function getMoodReplyReceivedMessage(
  senderName: string | null,
  mood: MoodType
): string {
  const name = senderName || '家族';
  return `💌 ${name}さんから気持ちが届きました！\n\n${MOOD_EMOJI[mood]} 「${MOOD_LABEL[mood]}」`;
}

// 家族が未登録の場合のメッセージ
export function getNoFamilyMessage(): string {
  return '見守り家族がまだ登録されていません。\n\n「家族登録」と送信して、\nコードを家族に伝えてくださいね。';
}
