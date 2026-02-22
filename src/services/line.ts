import type { Env, LineProfile } from '../types';

const LINE_API_BASE = 'https://api.line.me/v2';

// 定数時間比較でタイミング攻撃を防ぐ
function safeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

// LINE署名を検証
export async function verifySignature(
  body: string,
  signature: string,
  channelSecret: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(channelSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(body)
  );

  const expectedSignature = btoa(
    String.fromCharCode(...new Uint8Array(signatureBuffer))
  );

  return safeEquals(signature, expectedSignature);
}

// クイックリプライアイテムの型
export interface QuickReplyItem {
  type: 'action';
  action: {
    type: 'postback';
    label: string;
    data: string;
    displayText?: string;
  };
}

// リプライメッセージを送信
export async function replyMessage(
  env: Env,
  replyToken: string,
  text: string,
  quickReply?: QuickReplyItem[]
): Promise<void> {
  const message: Record<string, unknown> = { type: 'text', text };
  if (quickReply && quickReply.length > 0) {
    message.quickReply = { items: quickReply };
  }

  const response = await fetch(`${LINE_API_BASE}/bot/message/reply`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [message],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Error sending reply:', error); // 詳細はログのみ
    throw new Error('Failed to send reply message'); // 汎用エラー
  }
}

// プッシュメッセージを送信
export async function pushMessage(
  env: Env,
  userId: string,
  text: string,
  quickReply?: QuickReplyItem[]
): Promise<void> {
  const message: Record<string, unknown> = { type: 'text', text };
  if (quickReply && quickReply.length > 0) {
    message.quickReply = { items: quickReply };
  }

  const response = await fetch(`${LINE_API_BASE}/bot/message/push`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({
      to: userId,
      messages: [message],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Error sending push message:', error); // 詳細はログのみ
    throw new Error('Failed to send push message'); // 汎用エラー
  }
}

// ユーザープロフィールを取得
export async function getLineProfile(
  env: Env,
  userId: string
): Promise<LineProfile | null> {
  const response = await fetch(`${LINE_API_BASE}/bot/profile/${userId}`, {
    headers: {
      Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
  });

  if (!response.ok) {
    if (response.status === 404) {
      return null;
    }
    const error = await response.text();
    console.error('Error fetching profile:', error); // 詳細はログのみ
    throw new Error('Failed to fetch user profile'); // 汎用エラー
  }

  return response.json();
}

// Webhook署名を生成
async function generateWebhookSignature(body: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(body)
  );

  return btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));
}

// 緊急通知を外部Webhookに送信
export async function sendEmergencyWebhook(
  env: Env,
  userId: string,
  displayName: string | null,
  emergencyEmail: string | null
): Promise<void> {
  if (!env.EMERGENCY_WEBHOOK_URL) {
    console.log('Emergency webhook URL not configured');
    return;
  }

  const payload = {
    type: 'emergency_alert',
    userId,
    displayName,
    emergencyEmail,
    timestamp: new Date().toISOString(),
    message: `${displayName || userId}さんから48時間以上反応がありません。安否確認が必要です。`,
  };

  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  // 認証ヘッダーを追加（シークレットが設定されている場合）
  if (env.EMERGENCY_WEBHOOK_SECRET) {
    headers['Authorization'] = `Bearer ${env.EMERGENCY_WEBHOOK_SECRET}`;
    headers['X-Webhook-Signature'] = await generateWebhookSignature(body, env.EMERGENCY_WEBHOOK_SECRET);
  }

  const response = await fetch(env.EMERGENCY_WEBHOOK_URL, {
    method: 'POST',
    headers,
    body,
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Error sending emergency webhook:', error); // 詳細はログのみ
    console.log('Emergency webhook failed, continuing without external notification'); // 汎用ログ
  }
}
