import { Hono } from 'hono';
import type {
  Env,
  LineWebhookBody,
  PostbackEvent,
  FollowEvent,
  MessageEvent,
  MoodType,
  ActionType,
  Profile,
} from '../types';
import { MOOD_EMOJI, MOOD_LABEL, MOOD_PICKER, isMoodType } from '../types';
import {
  verifySignature,
  replyMessage,
  getLineProfile,
  pushMessage,
  QuickReplyItem,
} from '../services/line';
import {
  createSupabaseClient,
  getProfile,
  createProfile,
  recordActivity,
  generatePairingCode,
  findUserByPairingCode,
  linkPartners,
  ensureMutualLink,
  recordMood,
  getLastActivity,
  getLatestMood,
} from '../services/supabase';
import {
  getReportMessage,
  getWelcomeMessage,
  getAskMoodMessage,
  getMoodSentMessage,
  getMoodReceivedMessage,
  getReplyPromptMessage,
  getNoPartnerMessage,
  getFallbackMessage,
  getStatusMessage,
  getStatusNoActivityMessage,
  getPairingCodeMessage,
  getPairingDoneMessage,
  getPairingCodeInvalidMessage,
  getPairingCodeNotFoundMessage,
  getPairingSelfMessage,
  getPairingTakenMessage,
  type PartnerSnapshot,
} from '../utils/messages';
import { classifyText } from '../utils/commands';

/** 気持ちボタン。postback の action 文字列は配信済みのものと互換を保つ */
function getMoodQuickReply(isReply: boolean = false): QuickReplyItem[] {
  const prefix = isReply ? 'reply_' : '';
  return MOOD_PICKER.map((mood) => ({
    type: 'action' as const,
    action: {
      type: 'postback' as const,
      label: `${MOOD_EMOJI[mood]} ${MOOD_LABEL[mood]}`,
      data: `action=${prefix}mood_${mood}`,
      displayText: `${MOOD_EMOJI[mood]} ${MOOD_LABEL[mood]}`,
    },
  }));
}

/** postback の action から気持ちを取り出す */
function extractMoodFromAction(action: string): MoodType | null {
  const match = action.match(/^(?:reply_)?mood_(.+)$/);
  if (!match) return null;
  const value = match[1];
  return isMoodType(value) ? value : null;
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

/** プロフィールを取得し、なければ作る */
async function ensureProfile(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  userId: string
): Promise<Profile> {
  const existing = await getProfile(supabase, userId);
  if (existing) return existing;

  const lineProfile = await getLineProfile(env, userId);
  return createProfile(supabase, userId, lineProfile?.displayName || null);
}

/**
 * 報告を1本に集約。
 * ここで ensureMutualLink を呼ぶことで、旧バージョンで片方向のまま
 * 取り残されたペアが、次の1タップで黙って直る。
 */
async function handleReport(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  profile: Profile,
  actionType: ActionType,
  replyToken: string
): Promise<void> {
  // 旧バージョンで片方向のまま取り残されたペアは、ここで黙って直る
  const partnerId = await ensureMutualLink(supabase, profile);

  const { streak } = await recordActivity(supabase, profile.line_user_id, actionType);
  const baseMessage = getReportMessage(actionType, streak);

  if (!partnerId) {
    await replyMessage(env, replyToken, baseMessage);
    return;
  }

  const partner = await getProfile(supabase, partnerId);
  const message = `${baseMessage}\n\n${getAskMoodMessage(partner?.display_name)}`;
  await replyMessage(env, replyToken, message, getMoodQuickReply(false));
}

/** 気持ちを送る（送信者への確認 + 相手へのプッシュ） */
async function handleSendMood(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  profile: Profile,
  partnerId: string,
  mood: MoodType,
  replyToken: string,
  isReply: boolean
): Promise<void> {
  await recordMood(supabase, profile.line_user_id, partnerId, mood);

  const partner = await getProfile(supabase, partnerId);
  await replyMessage(env, replyToken, getMoodSentMessage(mood, partner?.display_name ?? null));

  // 相手へ。返事にもボタンを付けて、何度でも投げ合えるようにする。
  // 押すのは人間なので機械的なループにはならない。1往復ごとに Push 1通。
  const received = getMoodReceivedMessage(profile.display_name, mood, isReply);
  await pushMessage(
    env,
    partnerId,
    received + getReplyPromptMessage(),
    getMoodQuickReply(true)
  );
}

/** 相手のようすをまとめる */
async function buildPartnerSnapshot(
  supabase: ReturnType<typeof createSupabaseClient>,
  me: Profile,
  partner: Profile
): Promise<PartnerSnapshot> {
  const [lastActivity, moodToMe, moodFromMe] = await Promise.all([
    getLastActivity(supabase, partner.line_user_id),
    getLatestMood(supabase, partner.line_user_id, me.line_user_id),
    getLatestMood(supabase, me.line_user_id, partner.line_user_id),
  ]);

  return {
    displayName: partner.display_name,
    lastActiveAt: new Date(partner.last_active_at),
    lastAction: lastActivity ? lastActivity.action_type : null,
    streakCount: partner.streak_count,
    latestMood:
      moodToMe && isMoodType(moodToMe.mood)
        ? { mood: moodToMe.mood, at: new Date(moodToMe.created_at) }
        : null,
    myLatestMood:
      moodFromMe && isMoodType(moodFromMe.mood)
        ? { mood: moodFromMe.mood, at: new Date(moodFromMe.created_at) }
        : null,
    myStreakCount: me.streak_count,
  };
}

/** 「どう？」への返事 */
async function handleStatus(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  profile: Profile,
  replyToken: string
): Promise<void> {
  const partnerId = await ensureMutualLink(supabase, profile);
  const partner = partnerId ? await getProfile(supabase, partnerId) : null;

  if (!partner) {
    await replyMessage(env, replyToken, getNoPartnerMessage());
    return;
  }

  const lastActivity = await getLastActivity(supabase, partner.line_user_id);
  if (!lastActivity) {
    await replyMessage(env, replyToken, getStatusNoActivityMessage(partner.display_name));
    return;
  }

  const snapshot = await buildPartnerSnapshot(supabase, profile, partner);
  await replyMessage(env, replyToken, getStatusMessage(snapshot), getMoodQuickReply(false));
}

/** ペア登録コードの入力を処理 */
async function handlePairSubmit(
  supabase: ReturnType<typeof createSupabaseClient>,
  profile: Profile,
  code: string
): Promise<string> {
  if (!code || !/^[A-Z0-9]{8}$/.test(code)) {
    return getPairingCodeInvalidMessage();
  }

  const targetUser = await findUserByPairingCode(supabase, code);
  if (!targetUser) {
    return getPairingCodeNotFoundMessage();
  }
  if (targetUser.line_user_id === profile.line_user_id) {
    return getPairingSelfMessage();
  }
  if (
    targetUser.emergency_line_user_id &&
    targetUser.emergency_line_user_id !== profile.line_user_id
  ) {
    return getPairingTakenMessage();
  }

  await linkPartners(supabase, targetUser.line_user_id, profile.line_user_id);
  return getPairingDoneMessage(targetUser.display_name);
}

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
  const profile = await ensureProfile(env, supabase, userId);
  const command = classifyText(event.message.text);

  // 何として解釈したかを残す。本文もIDも出さない。
  // リッチメニューのラベルを変えたときに、報告が別の種別へ化けていないか確かめられる。
  console.log(`Classified as: ${command.kind}`);

  switch (command.kind) {
    case 'report':
      await handleReport(env, supabase, profile, command.action, event.replyToken);
      return;

    case 'status':
      await handleStatus(env, supabase, profile, event.replyToken);
      return;

    case 'pair_submit': {
      const replyText = await handlePairSubmit(supabase, profile, command.code);
      await replyMessage(env, event.replyToken, replyText);
      return;
    }

    case 'pair_request': {
      const code = await generatePairingCode(supabase, userId);
      await replyMessage(env, event.replyToken, getPairingCodeMessage(code));
      return;
    }
  }

  // 何に一致しなかったかを残す。リッチメニューが送る文字列が
  // 語彙表とずれていると報告が丸ごと死ぬので、ここだけは必ず見えるようにする。
  console.log(`Unmatched text: ${JSON.stringify(event.message.text)}`);
  await replyMessage(env, event.replyToken, getFallbackMessage());
}

// Postbackイベント処理
async function handlePostback(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>,
  event: PostbackEvent
): Promise<void> {
  const userId = event.source.userId;
  const data = new URLSearchParams(event.postback.data);
  const action = data.get('action');

  if (!action) {
    console.log('No action in postback data');
    return;
  }

  const profile = await ensureProfile(env, supabase, userId);

  // 外出/おうちの報告
  if (action === 'out' || action === 'home') {
    const actionType: ActionType = action === 'out' ? 'went_out' : 'stayed_home';
    await handleReport(env, supabase, profile, actionType, event.replyToken);
    return;
  }

  // 相手のようす
  if (action === 'status') {
    await handleStatus(env, supabase, profile, event.replyToken);
    return;
  }

  // 気持ちを送る
  const mood = extractMoodFromAction(action);
  if (mood) {
    const isReply = action.startsWith('reply_');

    // 相手を特定する。自分の行が空でも、相手側から張られていれば拾って直す
    const partnerId = await ensureMutualLink(supabase, profile);

    if (!partnerId) {
      await replyMessage(env, event.replyToken, getNoPartnerMessage());
      return;
    }

    await handleSendMood(env, supabase, profile, partnerId, mood, event.replyToken, isReply);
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
