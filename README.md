# おでかけチェック (Odekake Check)

離れているふたりが、今日も元気だよと伝え合うための LINE Bot。

ボタンをひとつ押すと「おでかけ中」か「おうち」が記録され、そのまま気持ちボタンが出る。
気持ち（❤️大好き / 🥺会いたい / 😊元気 / 🙏ありがとう / 😫つかれた / 😴ねむい）を送ると相手に届き、
相手はその場で返せる。「どう？」と打てば、相手の最後の報告が経過時間で見られる。

開いて、押して、閉じる。5秒で終わることを守る。チャットは LINE 本体でやればいい。

> **経緯**: もともとは高齢者向けの安否確認ボットとして作った。
> 実際にはふたりで使われているので、そちらを前提に作り直してある。
> データ構造（`profiles` / `activity_logs` / `mood_logs`）は当時のまま。

## 使い方

| 送るもの | 起きること |
|---|---|
| リッチメニューの「おでかけ」 | 外出を記録 → 気持ちボタンが出る（記録だけでは相手に通知は飛ばない） |
| リッチメニューの「おうち」 | 在宅を記録 → 気持ちボタンが出る（同上） |
| `どう？` | 相手の最後の報告・届いた気持ち・ふたりの連続日数 |
| `ペア` | ペア登録コードを発行（24時間有効） |
| `ペア ABC23XYZ` | もらったコードでペアになる |

旧バージョンの言い方（`外出` `在宅` `家族登録` `見守り XXXX`）もそのまま通る。

## Tech Stack

- **Runtime**: Cloudflare Workers
- **Framework**: Hono (TypeScript)
- **Database**: Supabase (PostgreSQL)
- **Messaging**: LINE Messaging API
- **Scheduler**: Cloudflare Workers Cron Triggers（毎時0分）

## Setup

```bash
npm install

# 環境変数を設定
wrangler secret put LINE_CHANNEL_SECRET
wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
wrangler secret put EMERGENCY_WEBHOOK_URL  # 未設定でもOK

# DBマイグレーション（Supabase SQL Editor で実行）
#   supabase/migrations/001_couple_mode.sql
# ⚠️ 必ずデプロイより先に実行すること

# デプロイ
npm run deploy
```

## Development

```bash
npm run dev    # ローカル開発サーバー
npm run build  # 型チェック
npm test       # テスト（vitest）
npm run lint   # Lint
```

## 設計のきまり

- **postback の `action` 文字列は変えない。** リッチメニューと、すでに相手の
  トーク画面に残っているボタンに焼き込まれている。ラベルだけ変える。
- **気持ちの種類は `src/types/index.ts` の `MOOD_EMOJI` が正。** DBに CHECK 制約はない。
- **文言に人の名前を書かない。** 表示名は LINE プロフィールから実行時に取る。
- **日付の境界は JST。** Workers は UTC で動くので `src/utils/time.ts` を通す。
