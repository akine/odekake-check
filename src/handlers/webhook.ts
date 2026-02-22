import { Hono } from 'hono';
import type { Env, LineWebhookBody, PostbackEvent, FollowEvent, MessageEvent, PostbackAction, MoodType } from '../types';
import { MOOD_EMOJI } from '../types';
import { verifySignature, replyMessage, getLineProfile, pushMessage, QuickReplyItem } from '../services/line';
import {
  createSupabaseClient,
  getProfile,
  createProfile,
  recordActivity,
  generatePairingCode,
  findUserByPairingCode,
  linkFamilyMember,
  recordMood,
  getWatchedUser,
} from '../services/supabase';
import {
  getWentOutMessage,
  getStayedHomeMessage,
  getWelcomeMessage,
  getAskMoodMessage,
  getMoodSentMessage,
  getMoodReceivedMessage,
  getMoodReplySentMessage,
  getMoodReplyReceivedMessage,
  getNoFamilyMessage,
} from '../utils/messages';

// 気分選択用クイックリプライを生成
function getMoodQuickReply(isReply: boolean = false): QuickReplyItem[] {
  const prefix = isReply ? 'reply_' : '';
  return [
    {
      type: 'action',
      action: {
        type: 'postback',
        label: `${MOOD_EMOJI.good} 元気`,
        data: `action=${prefix}mood_good`,
        displayText: `${MOOD_EMOJI.good} 元気`,
      },
    },
    {
      type: 'action',
      action: {
        type: 'postback',
        label: `${MOOD_EMOJI.normal} ふつう`,
        data: `action=${prefix}mood_normal`,
        displayText: `${MOOD_EMOJI.normal} ふつう`,
      },
    },
    {
      type: 'action',
      action: {
        type: 'postback',
        label: `${MOOD_EMOJI.tired} 疲れた`,
        data: `action=${prefix}mood_tired`,
        displayText: `${MOOD_EMOJI.tired} 疲れた`,
      },
    },
  ];
}

// postback dataから気分を抽出
function extractMoodFromAction(action: string): MoodType | null {
  if (action.includes('mood_good')) return 'good';
  if (action.includes('mood_normal')) return 'normal';
  if (action.includes('mood_tired')) return 'tired';
  return null;
}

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
          console.log(`Unhandled event type: ${(event as { type: string }).type}`);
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

  // テキストの正規化と厳密なパターンマッチング
  const normalizedText = text.toLowerCase().trim();
  
  if (normalizedText === '外出' || normalizedText === '外に出た' || 
      normalizedText === 'がいしゅつ' || normalizedText === 'そとにでた') {
    const { profile: updatedProfile } = await recordActivity(supabase, userId, 'went_out');
    const baseMessage = getWentOutMessage(updatedProfile.streak_count);

    // 家族が登録されている場合は気分を聞く
    if (profile.emergency_line_user_id) {
      const message = `${baseMessage}\n\n${getAskMoodMessage()}`;
      await replyMessage(env, event.replyToken, message, getMoodQuickReply(false));
      return;
    }
    replyText = baseMessage;
  } else if (normalizedText === '在宅' || normalizedText === '家で元気' || 
             normalizedText === 'ざいたく' || normalizedText === 'いえでげんき' ||
             normalizedText === '家にいる' || normalizedText === 'いえにいる') {
    await recordActivity(supabase, userId, 'stayed_home');
    const baseMessage = getStayedHomeMessage();

    // 家族が登録されている場合は気分を聞く
    if (profile.emergency_line_user_id) {
      const message = `${baseMessage}\n\n${getAskMoodMessage()}`;
      await replyMessage(env, event.replyToken, message, getMoodQuickReply(false));
      return;
    }
    replyText = baseMessage;
  } else if (text === '家族登録') {
    // ペアリングコードを発行
    const code = await generatePairingCode(supabase, userId);
    replyText = `🔗 家族登録用コード\n\n【 ${code} 】\n\nこのコードを見守ってくれる家族に伝えてください。\n\n家族の方は、このBotを友だち追加して\n「見守り ${code}」\nと送信してください。`;
  } else if (text.startsWith('見守り ') || text.startsWith('見守り')) {
    // ペアリングコードで家族登録
    const code = text.replace(/^見守り\s*/, '').trim().toUpperCase();
    
    // 厳密なバリデーション: 8文字の英数字のみ
    if (!code || !/^[A-Z0-9]{8}$/.test(code)) {
      replyText = '正しい形式のコードを入力してください。\n例：見守り ABC123XY\n\n※8文字の英数字で入力してください。';
    } else {
      const targetUser = await findUserByPairingCode(supabase, code);
      if (!targetUser) {
        replyText = 'コードが見つかりません。\n\n以下の可能性があります：\n• 有効期限切れ（24時間）\n• コードが間違っている\n• すでに使用済み';
      } else if (targetUser.line_user_id === userId) {
        replyText = '自分自身を見守り対象にすることはできません。';
      } else if (targetUser.emergency_line_user_id) {
        replyText = 'このユーザーは既に他の家族に見守り登録されています。';
      } else {
        await linkFamilyMember(supabase, targetUser.line_user_id, userId);
        replyText = `✅ 登録完了！\n\n${targetUser.display_name || 'ユーザー'}さんの見守り登録が完了しました。\n\n48時間以上反応がない場合、あなたに通知が届きます。`;
      }
    }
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

  // 外出/在宅の処理
  if (action === 'out' || action === 'home') {
    const actionType = action === 'out' ? 'went_out' : 'stayed_home';
    const { profile: updatedProfile } = await recordActivity(supabase, userId, actionType);

    const baseMessage = action === 'out'
      ? getWentOutMessage(updatedProfile.streak_count)
      : getStayedHomeMessage();

    // 家族が登録されている場合は気分を聞く
    if (profile.emergency_line_user_id) {
      const message = `${baseMessage}\n\n${getAskMoodMessage()}`;
      await replyMessage(env, event.replyToken, message, getMoodQuickReply(false));
    } else {
      await replyMessage(env, event.replyToken, baseMessage);
    }
    return;
  }

  // 気分選択の処理（高齢者 → 家族）
  const mood = extractMoodFromAction(action);
  if (mood && !action.startsWith('reply_')) {
    if (!profile.emergency_line_user_id) {
      await replyMessage(env, event.replyToken, getNoFamilyMessage());
      return;
    }

    // 気分を記録
    await recordMood(supabase, userId, profile.emergency_line_user_id, mood);

    // 送信者に確認メッセージ
    await replyMessage(env, event.replyToken, getMoodSentMessage(mood));

    // 家族にPush通知（気持ちを返すボタン付き）
    const familyMessage = getMoodReceivedMessage(profile.display_name, mood);
    await pushMessage(env, profile.emergency_line_user_id, familyMessage, getMoodQuickReply(true));
    return;
  }

  // 気分の返信処理（家族 → 高齢者）
  if (mood && action.startsWith('reply_')) {
    // この家族が見守っている高齢者を取得
    const watchedUser = await getWatchedUser(supabase, userId);
    if (!watchedUser) {
      await replyMessage(env, event.replyToken, '見守り対象の方が見つかりませんでした。');
      return;
    }

    // 気分を記録
    await recordMood(supabase, userId, watchedUser.line_user_id, mood);

    // 家族に確認メッセージ
    await replyMessage(env, event.replyToken, getMoodReplySentMessage(mood));

    // 高齢者にPush通知
    const elderMessage = getMoodReplyReceivedMessage(profile.display_name, mood);
    await pushMessage(env, watchedUser.line_user_id, elderMessage);
    return;
  }

  console.log(`Unknown action: ${action}`);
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
