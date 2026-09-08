-- =============================================================================
-- 001_couple_mode.sql
--
-- 「高齢者の安否確認」から「離れているふたりが気持ちを送り合う」への作り直しに
-- 必要なスキーマ変更。Supabase の SQL Editor で上から順に実行する。
--
-- ⚠️ 実行順序は必ず「このSQL → wrangler deploy」。
--    逆にすると、新しい気持ち（大好き/会いたい/ありがとう/ねむい）を押した瞬間に
--    CHECK 制約で INSERT が落ちて、相手に何も届かない。
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. 気持ちの種類を増やせるようにする
--
-- mood_logs.mood の CHECK 制約は good/normal/tired の3つに固定されている。
-- 言葉を足すたびに DDL を打つのは筋が悪いので、制約自体を外して
-- バリデーションは TypeScript 側（src/types/index.ts の MOOD_EMOJI）に寄せる。
--
-- 制約名は CREATE TABLE 時に自動命名されているので、まず名前を確認する。
-- -----------------------------------------------------------------------------

-- ① 制約名を確認（結果に mood_logs_mood_check のような名前が出る）
SELECT conname
FROM pg_constraint
WHERE conrelid = 'mood_logs'::regclass
  AND contype = 'c';

-- ② 確認できた名前で外す（通常は下のままで通る）
ALTER TABLE mood_logs DROP CONSTRAINT IF EXISTS mood_logs_mood_check;


-- -----------------------------------------------------------------------------
-- 2. ペア登録コードの有効期限
--
-- コードは今まで無期限だった。24時間で失効させる。
-- -----------------------------------------------------------------------------

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS pairing_code_expires_at TIMESTAMPTZ;

-- 既に配ってあるコードは期限不明なので、この場で失効させる（出し直せばよい）
UPDATE profiles
SET pairing_code = NULL,
    pairing_code_expires_at = NULL
WHERE pairing_code IS NOT NULL;


-- -----------------------------------------------------------------------------
-- 3. 片方向のまま残っているペアを双方向に直す
--
-- 旧実装では、コードを「入力した側」の emergency_line_user_id が空のままだった。
-- そのため入力した側の報告や気持ちは相手に届かない（＝一方通行）。
-- おたがいを指すように埋める。
--
-- ※ アプリ側にも同じ修復処理が入っているので、ここを飛ばしても
--   次に報告ボタンを押した時点で直る。すぐ直したいならこれを実行する。
-- -----------------------------------------------------------------------------

UPDATE profiles AS partner
SET emergency_line_user_id = owner.line_user_id
FROM profiles AS owner
WHERE owner.emergency_line_user_id = partner.line_user_id
  AND partner.emergency_line_user_id IS NULL;


-- -----------------------------------------------------------------------------
-- 4. 「どう？」で使う検索を速くする
--
-- 相手→自分 の直近1件を引くので、複合インデックスを張っておく。
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_mood_logs_pair_created
  ON mood_logs (from_user_id, to_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_created
  ON activity_logs (line_user_id, created_at DESC);


-- -----------------------------------------------------------------------------
-- 確認用
-- -----------------------------------------------------------------------------

-- ペアがおたがいを向いているか（両方の行が出て、相手が入れ違いになっていればOK）
-- SELECT line_user_id, display_name, emergency_line_user_id, streak_count
-- FROM profiles;
