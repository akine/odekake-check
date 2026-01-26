import type { Env } from '../types';
import { pushMessage, sendEmergencyWebhook } from '../services/line';
import {
  createSupabaseClient,
  getInactiveUsers24h,
  getInactiveUsers48h,
  updateUserStatus,
} from '../services/supabase';
import { getReminder24hMessage, getEmergency48hMessage } from '../utils/messages';

// Cronジョブハンドラ
export async function handleCron(env: Env): Promise<void> {
  const supabase = createSupabaseClient(env);

  // 24時間無反応ユーザーにリマインド送信
  await send24hReminders(env, supabase);

  // 48時間無反応ユーザーに緊急確認送信
  await send48hEmergencyAlerts(env, supabase);
}

// 24時間無反応ユーザーへのリマインド
async function send24hReminders(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>
): Promise<void> {
  const inactiveUsers = await getInactiveUsers24h(supabase);

  console.log(`Found ${inactiveUsers.length} users inactive for 24h`);

  for (const user of inactiveUsers) {
    try {
      // リマインドメッセージを送信
      await pushMessage(env, user.line_user_id, getReminder24hMessage());

      // ステータスを yellow に更新
      await updateUserStatus(supabase, user.line_user_id, 'yellow');

      console.log(`Sent 24h reminder to user: ${user.line_user_id}`);
    } catch (error) {
      console.error(`Failed to send reminder to ${user.line_user_id}:`, error);
    }
  }
}

// 48時間無反応ユーザーへの緊急確認
async function send48hEmergencyAlerts(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>
): Promise<void> {
  const inactiveUsers = await getInactiveUsers48h(supabase);

  console.log(`Found ${inactiveUsers.length} users inactive for 48h`);

  for (const user of inactiveUsers) {
    try {
      // 緊急確認メッセージを本人に送信
      await pushMessage(env, user.line_user_id, getEmergency48hMessage());

      // ステータスを red に更新
      await updateUserStatus(supabase, user.line_user_id, 'red');

      // 家族のLINEに緊急通知を送信
      if (user.emergency_line_user_id) {
        const familyMessage = `⚠️【見守りアラート】\n\nあなたが見守り登録している\n「${user.display_name || 'ご家族'}」さんから\n48時間以上おでかけチェックへの\n反応がありません。\n\n直接連絡を取って\n安否確認をお願いします。`;
        await pushMessage(env, user.emergency_line_user_id, familyMessage);
        console.log(`Sent family alert to: ${user.emergency_line_user_id}`);
      }

      // 外部Webhookにも通知（設定されている場合）
      await sendEmergencyWebhook(
        env,
        user.line_user_id,
        user.display_name,
        user.emergency_email
      );

      console.log(`Sent 48h emergency alert for user: ${user.line_user_id}`);
    } catch (error) {
      console.error(`Failed to send emergency alert for ${user.line_user_id}:`, error);
    }
  }
}
