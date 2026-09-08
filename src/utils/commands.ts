// ---------------------------------------------------------------------------
// テキストの振り分け。
//
// リッチメニューは postback ではなく「テキストメッセージ」を送る設定なので、
// ここが報告そのものの入口。旧バージョンが送る文字列を取りこぼすと
// 報告が丸ごと死ぬため、旧ラベルは必ず残したまま増やす。
// ---------------------------------------------------------------------------

export type Command =
  | { kind: 'report'; action: 'went_out' | 'stayed_home' }
  | { kind: 'status' }
  | { kind: 'pair_request' }
  | { kind: 'pair_submit'; code: string }
  | { kind: 'unknown' };

const WENT_OUT_WORDS = [
  '外出',
  '外に出た',
  'がいしゅつ',
  'そとにでた',
  'おでかけ',
  'おでかけ中',
  'でかけた',
];

const STAYED_HOME_WORDS = [
  '在宅',
  '家で元気',
  'ざいたく',
  'いえでげんき',
  '家にいる',
  'いえにいる',
  'おうち',
  'おうちにいる',
  'いえ',
];

// すべて normalizeForMatch() を通したあとの形で書く（？や絵文字は書かない）
// 「元気」単体は入れない。リッチメニューのラベル次第で在宅報告と衝突し、
// 報告が黙って「相手のようす」に化ける。
const STATUS_WORDS = ['どう', '今日どう', 'いまどう', 'ようす', '様子'];

// コードを出してほしいとき（「家族登録」は旧バージョンからの言い方）
const PAIR_REQUEST_WORDS = [
  'ペア',
  'ペア登録',
  'ぺあ',
  'ぺあとうろく',
  '家族登録',
  '相手登録',
];

// コードを入力するとき（「見守り」は旧バージョンからの言い方）
const PAIR_SUBMIT_PREFIXES = ['ペア', 'ぺあ', '見守り'];

/**
 * 照合用に飾りを剥がす。
 *
 * リッチメニューは「外に出た！🌸」のように絵文字と句読点を付けて送ってくる。
 * 完全一致で見ていると、メニューの見た目をちょっと変えただけで
 * 報告が丸ごと届かなくなる（実際そうなっていた）ので、
 * 装飾を落としてから比べる。
 */
export function normalizeForMatch(text: string): string {
  return (
    text
      .toLowerCase()
      // 絵文字・異体字セレクタ・ZWJ
      .replace(/[\p{Extended_Pictographic}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
      // 空白
      .replace(/\s+/gu, '')
      // 句読点・記号
      .replace(/[！!？?。、．，,.・…‥〜~ー－—–\-「」『』（）()\[\]【】:：;；"'`]/gu, '')
      .trim()
  );
}

export function classifyText(rawText: string): Command {
  const text = rawText.trim();
  const normalized = normalizeForMatch(text);

  if (WENT_OUT_WORDS.includes(normalized)) {
    return { kind: 'report', action: 'went_out' };
  }
  if (STAYED_HOME_WORDS.includes(normalized)) {
    return { kind: 'report', action: 'stayed_home' };
  }
  if (STATUS_WORDS.includes(normalized)) {
    return { kind: 'status' };
  }

  // 「ペア登録」は接頭辞「ペア」にも一致してしまうので、完全一致を先に見る
  if (PAIR_REQUEST_WORDS.includes(normalized)) {
    return { kind: 'pair_request' };
  }

  const prefix = PAIR_SUBMIT_PREFIXES.find(
    (candidate) => text.startsWith(candidate) && text.length > candidate.length
  );
  if (prefix) {
    const code = text
      .slice(prefix.length)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    return { kind: 'pair_submit', code };
  }

  return { kind: 'unknown' };
}
