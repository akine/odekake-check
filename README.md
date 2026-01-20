# おでかけチェック (Odekake Check)

高齢者向け見守りLINE Bot - 「監視」ではなく「外出記録」というポジティブなアプローチで安否確認を実現

## Goal

みんなに使ってもらって収益化まで持っていく

## Roadmap

### Phase 1: PoC & ファンベース構築 (現在)
- [x] コア機能実装（外出/在宅記録、ストリーク、24h/48hアラート）
- [x] リッチメニュー作成
- [x] Supabaseセットアップ
- [x] Cloudflare Workersへデプロイ
- [x] 実機テスト（自分）
- [ ] 実機テスト（家族・友人に使ってもらう）
- [ ] フィードバック収集・改善

### Phase 2: データ価値化 & 自治体実証
- [ ] プレミアムプラン（月額300円）
- [ ] 履歴カレンダー（LIFF）
- [ ] 親子ペアリング機能
- [ ] 自治体への提案

### Phase 3: インフラ化
- [ ] シルバーパス連携
- [ ] B2G本格展開

## Tech Stack

- **Runtime**: Cloudflare Workers
- **Framework**: Hono (TypeScript)
- **Database**: Supabase (PostgreSQL)
- **Messaging**: LINE Messaging API
- **Scheduler**: Cloudflare Workers Cron Triggers

## Setup

```bash
npm install

# 環境変数を設定
wrangler secret put LINE_CHANNEL_SECRET
wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
wrangler secret put EMERGENCY_WEBHOOK_URL

# デプロイ
npm run deploy
```

## Development

```bash
npm run dev    # ローカル開発サーバー
npm run build  # ビルド
npm test       # テスト
npm run lint   # Lint
```
