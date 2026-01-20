import { Hono } from 'hono';
import type { Env, LineWebhookBody, PostbackEvent, FollowEvent, MessageEvent, PostbackAction } from '../types';
import { verifySignature, replyMessage, getLineProfile } from '../services/line';
import {
  createSupabaseClient,
  getProfile,
  createProfile,
  recordActivity,
} from '../services/supabase';
import {
  getWentOutMessage,
  getStayedHomeMessage,
  getWelcomeMessage,
} from '../utils/messages';

const webhook = new Hono<{ Bindings: Env }>();

// LINE Webhookエンドポイント
webhook.post('/webhook', async (c) => {
  const signature = c.req.header('x-line-signature');
  if (!signature) {
    return c.json({ error: 'Missing signature' }, 400);
  }

  const body = await c.req.text();

  // 署名検証
  const isValid = await verifySignature(body, signature, c.env.LINE_CHANNEL_SECRET);
  if (!isValid) {
    return c.json({ error: 'Invalid signature' }, 401);
  }

  const webhookBody: LineWebhookBody = JSON.parse(body);
  const supabase = createSupabaseClient(c.env);

  // イベントを処理
  for (const event of webhookBody.events) {
    try {
      switch (event.type) {
        case 'postback':
          await handlePostback(c.env, supabase, event as PostbackEvent);
          break;
        case 'message':
          await handleMessage(c.env, supabase, event as MessageEvent);
          break;
        case 'follow':
          await handleFollow(c.env, supabase, event as FollowEvent);
          break;
        default:
          console.log(`Unhandled event type: ${event.type}`);
      }
    } catch (error) {
      console.error('Error handling event:', error);
    }
  }

  return c.json({ success: true });
});

// Messageイベント処理（テキストメッセージ）
async function handleMessage(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  event: MessageEvent
): Promise<void> {
  if (event.message.type !== 'text' || !event.message.text) {
    return;
  }

  const userId = event.source.userId;
  const text = event.message.text.trim();

  // プロフィールが存在しない場合は作成
  let profile = await getProfile(supabase, userId);
  if (!profile) {
    const lineProfile = await getLineProfile(env, userId);
    profile = await createProfile(supabase, userId, lineProfile?.displayName || null);
  }

  let replyText: string;

  // テキストに応じて処理を分岐
  if (text === '外出' || text.includes('外に出た')) {
    const { profile: updatedProfile } = await recordActivity(supabase, userId, 'went_out');
    replyText = getWentOutMessage(updatedProfile.streak_count);
  } else if (text === '在宅' || text.includes('家で元気')) {
    await recordActivity(supabase, userId, 'stayed_home');
    replyText = getStayedHomeMessage();
  } else {
    // 未対応のテキストは無視（または案内メッセージ）
    replyText = '下のメニューボタンをタップしてね 👇';
  }

  await replyMessage(env, event.replyToken, replyText);
}

// Postbackイベント処理
async function handlePostback(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  event: PostbackEvent
): Promise<void> {
  const userId = event.source.userId;
  const data = new URLSearchParams(event.postback.data);
  const action = data.get('action') as PostbackAction | null;

  if (!action) {
    console.log('No action in postback data');
    return;
  }

  // プロフィールが存在しない場合は作成
  let profile = await getProfile(supabase, userId);
  if (!profile) {
    const lineProfile = await getLineProfile(env, userId);
    profile = await createProfile(supabase, userId, lineProfile?.displayName || null);
  }

  let replyText: string;

  switch (action) {
    case 'out': {
      const { profile: updatedProfile, isNewStreak } = await recordActivity(
        supabase,
        userId,
        'went_out'
      );
      replyText = getWentOutMessage(updatedProfile.streak_count);
      break;
    }
    case 'home': {
      await recordActivity(supabase, userId, 'stayed_home');
      replyText = getStayedHomeMessage();
      break;
    }
    default:
      console.log(`Unknown action: ${action}`);
      return;
  }

  await replyMessage(env, event.replyToken, replyText);
}

// Followイベント処理（友だち追加）
async function handleFollow(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  event: FollowEvent
): Promise<void> {
  const userId = event.source.userId;

  // 既存ユーザーかチェック
  const existingProfile = await getProfile(supabase, userId);
  if (existingProfile) {
    // 再フォローの場合はウェルカムメッセージのみ送信
    await replyMessage(env, event.replyToken, getWelcomeMessage());
    return;
  }

  // LINEプロフィールを取得
  const lineProfile = await getLineProfile(env, userId);

  // 新規プロフィールを作成
  await createProfile(supabase, userId, lineProfile?.displayName || null);

  // ウェルカムメッセージを送信
  await replyMessage(env, event.replyToken, getWelcomeMessage());
}

export default webhook;
