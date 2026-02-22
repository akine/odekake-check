import { Hono } from 'hono';
import type { Env } from './types';
import webhook from './handlers/webhook';
import { handleCron } from './handlers/cron';
import { createSupabaseClient, getProfile } from './services/supabase';
import { pushMessage } from './services/line';
import { getEmergency48hMessage } from './utils/messages';

const app = new Hono<{ Bindings: Env }>();

// ヘルスチェックエンドポイント
app.get('/', (c) => {
  return c.json({
    status: 'ok',
    service: 'odekake-check',
    timestamp: new Date().toISOString(),
  });
});

// テスト用：緊急通知を手動発火（開発・テスト環境のみ）
app.get('/test-alert', async (c) => {
  // 本番環境では無効化
  const environment = c.env.ENVIRONMENT || 'production';
  if (environment === 'production') {
    return c.json({ error: 'This endpoint is disabled in production for security reasons' }, 403);
  }

  // 管理者認証チェック
  const adminToken = c.req.header('X-Admin-Token');
  if (!adminToken || adminToken !== c.env.ADMIN_SECRET) {
    return c.json({ error: 'Unauthorized: Valid admin token required' }, 401);
  }

  const userId = c.req.query('user_id');
  if (!userId) {
    return c.json({ error: 'user_id is required' }, 400);
  }

  // ユーザーIDの妥当性をチェック（LINE User IDの形式）
  if (!userId.match(/^U[0-9a-f]{32}$/)) {
    return c.json({ error: 'Invalid LINE user_id format' }, 400);
  }

  const supabase = createSupabaseClient(c.env);
  const profile = await getProfile(supabase, userId);

  if (!profile) {
    return c.json({ error: 'User not found' }, 404);
  }

  try {
    // 本人に緊急メッセージ送信
    await pushMessage(c.env, profile.line_user_id, getEmergency48hMessage());

    // 家族に通知送信
    if (profile.emergency_line_user_id) {
      const familyMessage = `⚠️【見守りアラート】\n\nあなたが見守り登録している\n「${profile.display_name || 'ご家族'}」さんから\n48時間以上おでかけチェックへの\n反応がありません。\n\n直接連絡を取って\n安否確認をお願いします。`;
      await pushMessage(c.env, profile.emergency_line_user_id, familyMessage);
    }

    return c.json({
      success: true,
      user: profile.display_name,
      notified_family: !!profile.emergency_line_user_id,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Test alert error:', error);
    return c.json({ error: 'Failed to send alert notifications' }, 500);
  }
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
