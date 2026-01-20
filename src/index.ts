import { Hono } from 'hono';
import type { Env } from './types';
import webhook from './handlers/webhook';
import { handleCron } from './handlers/cron';

const app = new Hono<{ Bindings: Env }>();

// ヘルスチェックエンドポイント
app.get('/', (c) => {
  return c.json({
    status: 'ok',
    service: 'odekake-check',
    timestamp: new Date().toISOString(),
  });
});

// LINE Webhookルートをマウント
app.route('/', webhook);

// Cloudflare Workers エクスポート
export default {
  fetch: app.fetch,

  // Cronトリガーハンドラ
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log(`Cron triggered at: ${new Date(event.scheduledTime).toISOString()}`);
    ctx.waitUntil(handleCron(env));
  },
};
