// 環境変数の型定義 (Cloudflare Workers Bindings)
export interface Env {
  LINE_CHANNEL_SECRET: string;
  LINE_CHANNEL_ACCESS_TOKEN: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  EMERGENCY_WEBHOOK_URL: string;
  EMERGENCY_WEBHOOK_SECRET?: string; // 外部Webhook認証用シークレット
  ADMIN_SECRET?: string; // テストアラート用管理者認証
  ENVIRONMENT?: string; // 本番/開発環境の識別
}

// Supabase テーブル型定義
export type UserStatus = 'green' | 'yellow' | 'red';
export type ActionType = 'went_out' | 'stayed_home';

/**
 * 送り合える気持ち。
 * good / normal / tired は初期からある値で、過去ログと配信済みボタンが
 * まだ使っているため絶対に消さない。以降は追加のみ。
 */
export type MoodType =
  | 'good'
  | 'normal'
  | 'tired'
  | 'love'
  | 'miss'
  | 'thanks'
  | 'sleepy';

export const MOOD_EMOJI: Record<MoodType, string> = {
  good: '😊',
  normal: '😐',
  tired: '😫',
  love: '❤️',
  miss: '🥺',
  thanks: '🙏',
  sleepy: '😴',
};

export const MOOD_LABEL: Record<MoodType, string> = {
  good: '元気',
  normal: 'ふつう',
  tired: 'つかれた',
  love: '大好き',
  miss: '会いたい',
  thanks: 'ありがとう',
  sleepy: 'ねむい',
};

/**
 * ボタンに並べる順番。LINE のクイックリプライは横スクロールするので、
 * いちばん送りたいものを先頭に置く。
 * 'normal' は選択肢から外す（過去ログの表示用に型としては残す）。
 */
export const MOOD_PICKER: MoodType[] = [
  'love',
  'miss',
  'good',
  'thanks',
  'tired',
  'sleepy',
];

export function isMoodType(value: string): value is MoodType {
  return Object.prototype.hasOwnProperty.call(MOOD_EMOJI, value);
}

export interface Profile {
  line_user_id: string;
  display_name: string | null;
  last_active_at: string;
  streak_count: number;
  emergency_email: string | null;
  emergency_line_user_id: string | null;
  pairing_code: string | null;
  pairing_code_expires_at?: string | null;
  status: UserStatus;
}

export interface ActivityLog {
  id: string;
  line_user_id: string;
  action_type: ActionType;
  created_at: string;
}

export interface MoodLog {
  id: string;
  from_user_id: string;
  to_user_id: string;
  mood: MoodType;
  created_at: string;
}

// LINE Webhook イベント型定義
export interface LineWebhookBody {
  destination: string;
  events: LineEvent[];
}

export type LineEvent = PostbackEvent | FollowEvent | MessageEvent;

interface BaseEvent {
  type: string;
  timestamp: number;
  source: {
    type: 'user' | 'group' | 'room';
    userId: string;
  };
  replyToken: string;
}

export interface PostbackEvent extends BaseEvent {
  type: 'postback';
  postback: {
    data: string;
  };
}

export interface FollowEvent extends BaseEvent {
  type: 'follow';
}

export interface MessageEvent extends BaseEvent {
  type: 'message';
  message: {
    type: string;
    id: string;
    text?: string;
  };
}

// LINE API レスポンス型
export interface LineProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  statusMessage?: string;
}

// Postback アクション型
/**
 * postback の action 文字列。
 * リッチメニューと配信済みメッセージのボタンに焼き込まれているため、
 * 表示ラベルは変えても、この文字列は絶対に変えない。
 * 気持ちは `mood_<MoodType>` / `reply_mood_<MoodType>` の形で増やせる。
 */
export type PostbackAction = 'out' | 'home' | 'status' | (string & {});
