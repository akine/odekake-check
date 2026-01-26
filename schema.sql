-- profiles テーブル: ユーザー情報と安否状態を管理
CREATE TABLE profiles (
  line_user_id TEXT PRIMARY KEY,
  display_name TEXT,
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  streak_count INTEGER DEFAULT 0,
  emergency_email TEXT,
  emergency_line_user_id TEXT,
  pairing_code TEXT,
  status TEXT DEFAULT 'green' CHECK (status IN ('green', 'yellow', 'red'))
);

-- activity_logs テーブル: 活動履歴を記録
CREATE TABLE activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  line_user_id TEXT REFERENCES profiles(line_user_id),
  action_type TEXT CHECK (action_type IN ('went_out', 'stayed_home')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- mood_logs テーブル: 気分の送り合いを記録
CREATE TABLE mood_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id TEXT REFERENCES profiles(line_user_id),
  to_user_id TEXT REFERENCES profiles(line_user_id),
  mood TEXT CHECK (mood IN ('good', 'normal', 'tired')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- インデックス
CREATE INDEX idx_profiles_status ON profiles(status);
CREATE INDEX idx_profiles_last_active ON profiles(last_active_at);
CREATE INDEX idx_activity_logs_user ON activity_logs(line_user_id);
CREATE INDEX idx_activity_logs_created ON activity_logs(created_at);
CREATE INDEX idx_mood_logs_from ON mood_logs(from_user_id);
CREATE INDEX idx_mood_logs_to ON mood_logs(to_user_id);
CREATE INDEX idx_mood_logs_created ON mood_logs(created_at);
