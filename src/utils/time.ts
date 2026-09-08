// 時刻ユーティリティ（Cloudflare Workers は UTC で動くため JST は自前で計算する）

export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** JST における通し日番号。同じ日なら同じ値になる */
export function jstDayIndex(date: Date): number {
  return Math.floor((date.getTime() + JST_OFFSET_MS) / DAY_MS);
}

/** JST の時刻を "14:02" 形式で返す */
export function jstClock(date: Date): string {
  const shifted = new Date(date.getTime() + JST_OFFSET_MS);
  const h = shifted.getUTCHours().toString();
  const m = shifted.getUTCMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

/** JST の時間帯ラベル。「朝」「昼」「夕方」「夜」 */
export function jstPartOfDay(date: Date): string {
  const shifted = new Date(date.getTime() + JST_OFFSET_MS);
  const h = shifted.getUTCHours();
  if (h < 5) return '夜中';
  if (h < 11) return '朝';
  if (h < 15) return '昼';
  if (h < 18) return '夕方';
  return '夜';
}

/**
 * 「いつだったか」を人間の言葉で返す。
 * 距離が離れている相手の状況は、色や記号より経過時間のほうが伝わる。
 */
export function describeMoment(at: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - at.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'たったいま';
  if (diffMin < 60) return `${diffMin}分前`;

  const dayDiff = jstDayIndex(now) - jstDayIndex(at);
  if (dayDiff === 0) return `今日の${jstPartOfDay(at)} ${jstClock(at)}`;
  if (dayDiff === 1) return `昨日の${jstPartOfDay(at)} ${jstClock(at)}`;
  if (dayDiff < 7) return `${dayDiff}日前`;
  const weeks = Math.floor(dayDiff / 7);
  if (dayDiff < 30) return `${weeks}週間前`;
  return `${Math.floor(dayDiff / 30)}ヶ月前`;
}
