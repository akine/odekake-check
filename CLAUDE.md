# CLAUDE.md - おでかけチェック

## プロジェクト概要

高齢者向け安否確認LINE Bot。中国の「Demumu」アプリにインスパイアされた、ゲーミフィケーション型の見守りサービス。

**コンセプト**: 「死んでいないかの確認」→「日々の外出（社会参加）の記録」へリフレーミング

**詳細な調査結果**: Deep Research資料はあきちゃんが持ってる。必要なら再度渡してもらう。

---

## 技術スタック

- **Backend**: Hono on Cloudflare Workers (TypeScript)
- **Database**: Supabase (PostgreSQL)
- **Scheduler**: Cloudflare Workers Cron Triggers (毎時0分)
- **Frontend**: LINE Messaging API (リッチメニュー駆動)

---

## 開発コマンド

```bash
# ローカル開発
npx wrangler dev

# デプロイ
npx wrangler deploy

# ログ確認（リアルタイム）
npx wrangler tail

# シークレット設定
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put EMERGENCY_WEBHOOK_URL  # 未設定でもOK
```

---

## 実装済み機能 ✅

- [x] リッチメニュー（外に出た / 家で元気）
- [x] Webhook基本動作（postback / message / follow）
- [x] Supabase連携（profiles, activity_logs）
- [x] 連続記録（streak_count）
- [x] 24時間リマインド送信（Cron）
- [x] 48時間緊急通知 - 本人へ
- [x] 48時間緊急通知 - 家族のLINEへ
- [x] 家族ペアリング機能（「家族登録」→「見守り XXXXXX」）
- [x] テスト用エンドポイント `/test-alert?user_id=xxx`
- [x] 気分送信機能（2026-01-26追加）
  - 外出/在宅報告後に気分を選択（😊元気 / 😐ふつう / 😫疲れた）
  - 家族にPush通知で気分が届く
  - 家族も気持ちを返せる（双方向コミュニケーション）
  - クイックリプライで簡単操作

---

## 未実装 / やれそうなこと 📝

### 優先度高

- [ ] **履歴閲覧（LIFF カレンダー）**
  - 「履歴を見る」ボタン用
  - カレンダー形式でスタンプ表示
  - LIFFで実装

- [ ] **リッチメニューのデザイン調整**
  - 現状テキストベース、画像付きメニューにすると視認性UP
  - LINE Official Account Managerで設定

### 優先度中

- [ ] **ウェルカムメッセージの改善**
  - 友だち追加時に使い方をもっと丁寧に説明
  - 「家族登録」の案内を含める

- [ ] **見守り解除機能**
  - 「見守り解除」コマンドで emergency_line_user_id をクリア

- [ ] **複数人見守り対応**
  - 現状1人しか登録できない
  - emergency_line_user_ids を配列にする or 別テーブル

- [ ] **24時間リマインドの文言改善**
  - 天気情報を入れるとか（外部API連携）

### 優先度低 / 将来

- [ ] **管理画面（ダッシュボード）**
  - ユーザー一覧、アクティブ率の可視化
  - 自治体向けにデータ提供する際に必要

- [ ] **プレミアム機能**
  - 家族への通知頻度カスタマイズ
  - 過去の健康レポート

- [ ] **シルバーパス連携**
  - 東京都のIC化（2025年10月〜）に合わせた連携検討

---

## テスト用エンドポイント

```
GET /test-alert?user_id=LINE_USER_ID
```

指定したユーザーが48時間無反応だった場合のアラートを手動発火。
本人と登録された家族の両方にメッセージが届く。

---

## データベース構造（Supabase）

### profiles
| カラム | 型 | 説明 |
|--------|-----|------|
| line_user_id | TEXT (PK) | LINE ユーザーID |
| display_name | TEXT | LINE表示名 |
| last_active_at | TIMESTAMPTZ | 最終活動日時 |
| streak_count | INTEGER | 連続記録日数 |
| emergency_email | TEXT | 緊急連絡先メール（未使用） |
| emergency_line_user_id | TEXT | 見守り家族のLINE ID |
| pairing_code | TEXT | ペアリング用一時コード |
| status | TEXT | green / yellow / red |

### activity_logs
| カラム | 型 | 説明 |
|--------|-----|------|
| id | UUID (PK) | ログID |
| line_user_id | TEXT (FK) | LINE ユーザーID |
| action_type | TEXT | went_out / stayed_home |
| created_at | TIMESTAMPTZ | 記録日時 |

### mood_logs
| カラム | 型 | 説明 |
|--------|-----|------|
| id | UUID (PK) | ログID |
| from_user_id | TEXT (FK) | 送信者のLINE ID |
| to_user_id | TEXT (FK) | 受信者のLINE ID |
| mood | TEXT | good / normal / tired |
| created_at | TIMESTAMPTZ | 送信日時 |

---

## 48時間無反応検知ロジック

1. Cronが毎時0分に実行
2. `last_active_at < 24時間前` かつ `status = green` → リマインド送信、status を yellow に
3. `last_active_at < 48時間前` かつ `status in (green, yellow)` → 緊急通知送信、status を red に、家族にもLINE通知

---

## ビジネスモデル案 💰

### 課金軸

| 機能 | 無料 | 有料（月額300〜500円） |
|------|------|----------------------|
| 見守り家族登録 | 1人 | 複数人 |
| 通知方法 | LINEのみ | LINE + メール + 電話 |
| 緊急時対応 | 家族に通知のみ | 運営が電話確認 |
| 履歴閲覧 | 直近7日 | 全期間 + レポート |

### 「家族がいない人」向けサービス（重要）

**本当のペインポイント**: 独居老人で見守ってくれる家族がいない

- 運営（またはAI）を緊急連絡先として登録可能に
- 48時間無反応 → 運営から電話確認 or AI音声通話
- 技術: Twilio + OpenAI Realtime API で実現可能
- これ自体を月額課金の目玉機能にできる

### ターゲット別展開

**B2C（個人向け）**
- 基本無料、プレミアム月額300〜500円
- 家族がいる人: 複数人登録、メール通知
- 家族がいない人: 運営見守りプラン

**B2G（自治体向け）**
- 孤独死対策予算、フレイル予防予算で導入
- 自治体がまとめて契約、住民に無料提供
- 匿名化データを自治体にフィードバック（外出率、アクティブ率など）

---

## 注意事項

- LINE Push APIは課金対象。Reply APIは無料。
- 基本はリッチメニュー（ユーザーが押す→Reply）で動作させ、Push は24h/48hアラートと気分送信のみ。
- 気分送信は1回につきPush 2通（家族への通知 + 返信時の高齢者への通知）
- 本番URL: https://odekake-check.weezer-and-you.workers.dev
- リッチメニューは**テキストメッセージ**を送る設定（postbackではない）。handleMessageで処理している。

---

## 開発ログ

### 2026-01-26: 気分送信機能を実装

**実装内容:**
- 外出/在宅報告後に気分を選択できるクイックリプライを追加
- 絵文字3種類: 😊元気 / 😐ふつう / 😫疲れた
- 家族にPush通知 → 家族も気持ちを返せる双方向コミュニケーション

**変更ファイル:**
- `src/types/index.ts` - MoodType, MOOD_EMOJI, MOOD_LABEL, MoodLog追加
- `src/services/line.ts` - クイックリプライ対応（QuickReplyItem型）
- `src/services/supabase.ts` - recordMood, getWatchedUser追加
- `src/utils/messages.ts` - 気分関連メッセージ追加
- `src/handlers/webhook.ts` - 気分送信フロー追加（handleMessage内）
- `schema.sql` - mood_logsテーブル追加

**Supabaseで実行したSQL:**
```sql
CREATE TABLE mood_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id TEXT REFERENCES profiles(line_user_id),
  to_user_id TEXT REFERENCES profiles(line_user_id),
  mood TEXT CHECK (mood IN ('good', 'normal', 'tired')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_mood_logs_from ON mood_logs(from_user_id);
CREATE INDEX idx_mood_logs_to ON mood_logs(to_user_id);
CREATE INDEX idx_mood_logs_created ON mood_logs(created_at);
```

**ハマったポイント:**
- リッチメニューがpostbackではなくテキストを送る設定だった
- handlePostbackではなくhandleMessageに気分選択を追加する必要があった

**Git:**
- master → main にリネーム済み
- GitHub: https://github.com/akine/odekake-check

---

## 競合情報

**らいみー（株式会社Tri-Arrow）** - 直接競合
- 詳細は `~/notes/articles/limee-vs-odekake-check.md` 参照
- 月額1,067円〜、2024年10月全国展開
- 立川市の助成対象機器に認定済み
