-- おでかけチェック データベーススキーマ

-- profiles テーブル: ユーザー情報と安否状態を管理
CREATE TABLE profiles (
  line_user_id TEXT PRIMARY KEY,
  display_name TEXT,
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  streak_count INTEGER DEFAULT 0,
  emergency_email TEXT,
  status TEXT DEFAULT 'green' CHECK (status IN ('green', 'yellow', 'red'))
);

-- activity_logs テーブル: 活動履歴を記録
CREATE TABLE activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  line_user_id TEXT REFERENCES profiles(line_user_id),
  action_type TEXT CHECK (action_type IN ('went_out', 'stayed_home')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- インデックス: ステータス別のユーザー検索用
CREATE INDEX idx_profiles_status ON profiles(status);

-- インデックス: 最終活動日時での検索用 (Cronジョブで使用)
CREATE INDEX idx_profiles_last_active ON profiles(last_active_at);

-- インデックス: 活動履歴のユーザー別検索用
CREATE INDEX idx_activity_logs_user ON activity_logs(line_user_id);

-- インデックス: 活動履歴の日時検索用
CREATE INDEX idx_activity_logs_created ON activity_logs(created_at);
