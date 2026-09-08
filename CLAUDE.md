# CLAUDE.md - おでかけチェック

## プロジェクト概要

離れているふたりが、今日も元気だよと伝え合うための LINE Bot。

**コンセプト**: 「元気？」と聞くために言葉をひねり出さなくていい。
ボタンひとつで今日のことが相手に届き、気持ちが返ってくる。

**いちばん大事な制約**: これはチャットアプリではない。
LINE 本体がすぐ隣にある以上、ここの価値は「開いて・押して・閉じる」が5秒で終わること。
自由テキストの中継や会話機能は足さない。

> **経緯**: もともとは高齢者向けの安否確認 Bot として作った（中国の「Demumu」着想）。
> 実際にはふたりで使われているので、2026-09-08 に
> ふたり用として全面的に作り直した。安否確認の仕組み（報告・48h沈黙・声かけ）は
> そのまま残っていて、意味づけと文言だけが変わっている。
> 高齢者向けの事業プランは末尾に「旧路線」として残してある。

---

## 技術スタック

- **Backend**: Hono on Cloudflare Workers (TypeScript)
- **Database**: Supabase (PostgreSQL)
- **Scheduler**: Cloudflare Workers Cron Triggers (毎時0分)
- **Frontend**: LINE Messaging API (リッチメニュー駆動)

---

## 開発コマンド

```bash
npx wrangler dev        # ローカル開発
npm test                # vitest
npx tsc --noEmit        # 型チェック
npx wrangler deploy     # デプロイ
npx wrangler tail       # ログ確認（リアルタイム）

# シークレット設定
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put EMERGENCY_WEBHOOK_URL  # 未設定でもOK
```

---

## 触るときの掟

| ルール | 理由 |
|---|---|
| postback の `action` 文字列（`out` `home` `mood_*` `reply_mood_*`）を変えない | リッチメニューと、すでに相手のトーク画面に残っているボタンに焼き込まれている。ラベルは自由に変えてよい |
| `WENT_OUT_WORDS` / `STAYED_HOME_WORDS` から旧ラベルを消さない | リッチメニューは **postback ではなくテキストメッセージ** を送る設定。取りこぼすと報告そのものが死ぬ |
| 気持ちの種類は `src/types/index.ts` の `MOOD_EMOJI` が正 | DB の CHECK 制約は外した。追加は TS だけで完結する |
| 文言に人の名前を書かない | 表示名は LINE プロフィールから実行時に取る |
| 日付の境界は JST | Workers は UTC で動く。必ず `src/utils/time.ts` を通す |
| 相手側への「まだ今日押してないよ」通知は足さない | 見守りであって愛情ではない。相手への通知は48h沈黙のときだけ |

---

## 機能

### 報告
リッチメニュー →「おでかけ」/「おうち」。どちらも連続日数にカウントされる。
大事なのは外に出たことではなく、今日も一声かけたこと。

### 気持ちを送る
報告のあとにクイックリプライで出る。相手には Push で届き、その場で返せる。
**返事にもボタンが付くので、何度でも投げ合える。** 止めるのは人間の指なので、
機械的なループにはならない。1往復ごとに Push 1通かかる。

| value | 表示 |
|---|---|
| `love` | ❤️ 大好き |
| `miss` | 🥺 会いたい |
| `good` | 😊 元気 |
| `thanks` | 🙏 ありがとう |
| `tired` | 😫 つかれた |
| `sleepy` | 😴 ねむい |
| `normal` | 😐 ふつう（過去ログ表示用。ボタンには出さない） |

### 「どう？」
相手の最後の報告を **経過時間** で返す（「今日の昼 14:02 に おでかけ 🚶」）。
色や信号ではなく時間で見せるのが肝。離れている相手について知りたいのは
「元気か」ではなく「いつ、こっちを思い出したか」だから。
届いた気持ち・こちらから送った気持ち・ふたりの連続日数も並ぶ。

### ペア登録
`ペア` → 8桁コード（24時間有効）→ 相手が `ペア ABC23XYZ`。
**双方向にリンクされる。** 旧実装は片方向で、コードを入力した側の報告が
相手に届かなかった。`ensureMutualLink()` が報告のたびに古いペアを黙って直す。

### そっと声をかける（Cron）
- 24時間あいた → 本人にだけリマインド、status を yellow に
- 48時間あいた → 本人と相手の両方に。責める言い方はしない。status を red に

---

## ファイル構成

```
src/
  index.ts              ヘルスチェック / test-alert / Cron エントリ
  handlers/
    webhook.ts          LINE イベントの入口。報告・気持ち・ペア・「どう？」
    cron.ts             24h / 48h の声かけ
  services/
    line.ts             LINE API（署名検証・reply・push）
    supabase.ts         DB アクセス
  utils/
    messages.ts         文言はぜんぶここ。他所に文字列を散らかさない
    streak.ts           連続日数の計算（純関数）
    time.ts             JST の日付境界・経過時間の日本語化（純関数）
  types/index.ts        MoodType / MOOD_EMOJI / postback の型
test/                   streak / time / messages の vitest
supabase/migrations/    Supabase SQL Editor で手で流す
```

`utils/streak.ts` と `utils/time.ts` は副作用のない純関数にしてある。
ロジックを足すときはここに置いてテストを書く。

---

## データベース構造（Supabase）

### profiles
| カラム | 型 | 説明 |
|--------|-----|------|
| line_user_id | TEXT (PK) | LINE ユーザーID |
| display_name | TEXT | LINE表示名 |
| last_active_at | TIMESTAMPTZ | 最終報告日時 |
| streak_count | INTEGER | 連続日数（JST基準・1日1回まで加算） |
| emergency_email | TEXT | 未使用 |
| emergency_line_user_id | TEXT | **ペアの相手。双方向に入る** |
| pairing_code | TEXT | ペア登録用の一時コード |
| pairing_code_expires_at | TIMESTAMPTZ | コードの期限（24時間） |
| status | TEXT | green / yellow / red（Cron の内部状態。UIには出さない） |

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
| mood | TEXT | **CHECK 制約なし。** 種類は TS 側が正 |
| created_at | TIMESTAMPTZ | 送信日時 |

---

## デプロイ手順（順序を守る）

1. `supabase/migrations/001_couple_mode.sql` を Supabase SQL Editor で実行
2. `npm test && npx tsc --noEmit`
3. `npx wrangler deploy`

**1 を飛ばして 3 をやると、新しい気持ちを押した瞬間に CHECK 制約で
INSERT が落ちて相手に何も届かない。**

---

## リッチメニュー（LINE Official Account Manager 側の作業）

コードからは変えられない。手で直す場合の推奨ラベル:

| いまのラベル | 推奨 | 送るテキスト |
|---|---|---|
| 外に出た | おでかけ 🚶 | `おでかけ`（`外出` のままでも動く） |
| 家で元気 | おうち 🏠 | `おうち`（`在宅` のままでも動く） |
| （なし） | どう？ 👀 | `どう？` |

送るテキストを変える場合は、必ず `src/handlers/webhook.ts` の
`WENT_OUT_WORDS` / `STAYED_HOME_WORDS` / `STATUS_WORDS` に入っている文字列にする。

---

## 注意事項

- LINE Push API は課金対象。Reply API は無料。
- 基本はリッチメニュー（押す→Reply）で動かし、Push は 24h/48h の声かけと
  気持ちの配達だけ。気持ち1往復で Push 2通。
- 本番URL: https://odekake-check.weezer-and-you.workers.dev
- `/test-alert` は `ENVIRONMENT !== 'production'` かつ `X-Admin-Token` 必須。
- `sendEmergencyWebhook` は `EMERGENCY_WEBHOOK_URL` 未設定なら何もしない。使っていない。

---

## 開発ログ

### 2026-09-08: ふたり用に全面作り直し

**いちばん効いた修正 — ペアが片方向だった**
`linkFamilyMember` はコードを発行した側の行にしか相手を書いていなかった。
そのため入力した側は `emergency_line_user_id` が空で、報告しても気持ちを送っても
相手に何も届かない。ずっと一方通行だった。

- `linkPartners()` で両方の行を書くように変更
- `ensureMutualLink()` を追加。報告と「どう？」のたびに呼ばれて、
  古いペアを黙って直す（何度呼んでも安全）
- SQL 側にも同じ修復を入れてある（`001_couple_mode.sql` の 3 番）

**連続日数のバグ**
- 1日に2回報告すると2つ増えていた → JST の日付単位に変更
- 「おでかけ」しかカウントしていなかった → 「おうち」も数える
- 判定は `computeNextStreak()` に切り出して純関数化・テスト済み
- **既存の数値は下げていない**（同日再報告は据え置き、0 のときだけ 1 に上げる）

**文言の全面書き換え**
「ご家族」「見守り」「安否確認」「〜してくださいね」を全撤去。
48h の文言は「このまま反応がない場合、ご家族に連絡します」→
「いそがしいだけならそれでいい。でも、ひとことだけでも届いたらうれしい人がいるよ」。
`test/messages.test.ts` が旧語彙の再混入を検出する。

**追加**
- 気持ちを3種から6種に（❤️🥺😊🙏😫😴）。DB の CHECK 制約は撤去
- 「どう？」で相手のようすを経過時間で見る
- ペア登録コードの24時間期限を有効化（TODO のまま眠っていた）

**やらないと決めたこと**
- 相手への「まだ今日押してないよ」通知（監視であって愛情ではない）
- 自由テキストの中継（LINE がある）

### 2026-01-26: 気分送信機能を実装

外出/在宅報告後に気分を選べるクイックリプライを追加。相手に Push で届き、返せる。

**ハマったポイント**: リッチメニューが postback ではなくテキストを送る設定だった。
`handlePostback` ではなく `handleMessage` 側に入口を作る必要があった。
（この性質はいまも同じ。上の「触るときの掟」を参照）

---

## 旧路線：高齢者向け見守りサービスとしての事業プラン

いまのコードはふたり用の言葉で喋る。以下は当時の検討メモで、**現在の実装とは一致しない**。
再開するなら文言の分岐（ペアの種類でメッセージを切り替える）から。

### 課金軸

| 機能 | 無料 | 有料（月額300〜500円） |
|------|------|----------------------|
| 見守り相手の登録 | 1人 | 複数人 |
| 通知方法 | LINEのみ | LINE + メール + 電話 |
| 緊急時対応 | 相手に通知のみ | 運営が電話確認 |
| 履歴閲覧 | 直近7日 | 全期間 + レポート |

### 「見守る人がいない人」向けサービス

本当のペインポイントは、独居で見守ってくれる人がいないこと。

- 運営（または AI）を緊急連絡先として登録可能に
- 48時間無反応 → 運営から電話確認 or AI 音声通話
- 技術: Twilio + OpenAI Realtime API で実現可能
- これ自体を月額課金の目玉にできる

### ターゲット別展開

- **B2C**: 基本無料、プレミアム月額300〜500円
- **B2G**: 孤独死対策・フレイル予防予算で自治体導入、匿名化データを還元

### 競合

**らいみー（株式会社Tri-Arrow）** — 月額1,067円〜、2024年10月全国展開、
立川市の助成対象機器に認定済み。詳細は `~/notes/articles/limee-vs-odekake-check.md`。

### 旧路線の未実装メモ

- 履歴閲覧（LIFF カレンダー）
- 複数人の見守り対応（`emergency_line_user_id` を配列 or 別テーブルに）
- ペア解除機能
- 管理画面（ユーザー一覧、アクティブ率）
