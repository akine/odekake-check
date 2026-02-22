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
export type MoodType = 'good' | 'normal' | 'tired';

// 気分の絵文字マッピング
export const MOOD_EMOJI: Record<MoodType, string> = {
  good: '😊',
  normal: '😐',
  tired: '😫',
};

export const MOOD_LABEL: Record<MoodType, string> = {
  good: '元気',
  normal: 'ふつう',
  tired: '疲れた',
};

export interface Profile {
  line_user_id: string;
  display_name: string | null;
  last_active_at: string;
  streak_count: number;
  emergency_email: string | null;
  emergency_line_user_id: string | null;
  pairing_code: string | null;
  pairing_code_expires_at?: string | null; // TODO: DBスキーマに追加する必要があります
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
export type PostbackAction =
  | 'out'
  | 'home'
  | 'mood_good'
  | 'mood_normal'
  | 'mood_tired'
  | 'reply_mood';
