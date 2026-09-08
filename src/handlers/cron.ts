import type { Env } from '../types';
import { pushMessage, sendEmergencyWebhook } from '../services/line';
import {
  createSupabaseClient,
  getInactiveUsers24h,
  getInactiveUsers48h,
  updateUserStatus,
} from '../services/supabase';
import {
  getReminder24hMessage,
  getQuiet48hMessage,
  getQuiet48hPartnerMessage,
} from '../utils/messages';

// Cronジョブハンドラ
export async function handleCron(env: Env): Promise<void> {
  const supabase = createSupabaseClient(env);

  // まる1日あいた人に、そっとリマインド
  await send24hReminders(env, supabase);

  // 2日あいた人と、その相手に声かけ
  await send48hQuietNotices(env, supabase);
}

// まる1日、報告がない人にそっと声をかける
async function send24hReminders(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>
): Promise<void> {
  const inactiveUsers = await getInactiveUsers24h(supabase);

  console.log(`Found ${inactiveUsers.length} users inactive for 24h`);

  for (const user of inactiveUsers) {
    try {
      await pushMessage(env, user.line_user_id, getReminder24hMessage());

      // ステータスを yellow に更新
      await updateUserStatus(supabase, user.line_user_id, 'yellow');

      console.log(`Sent 24h reminder to user: ${user.line_user_id}`);
    } catch (error) {
      console.error(`Failed to send reminder to ${user.line_user_id}:`, error);
    }
  }
}

// 2日あいた人と、その相手に声をかける
async function send48hQuietNotices(
  env: Env,
  supabase: ReturnType<typeof createSupabaseClient>
): Promise<void> {
  const inactiveUsers = await getInactiveUsers48h(supabase);

  console.log(`Found ${inactiveUsers.length} users inactive for 48h`);

  for (const user of inactiveUsers) {
    try {
      // 本人へ
      await pushMessage(env, user.line_user_id, getQuiet48hMessage());

      // ステータスを red に更新
      await updateUserStatus(supabase, user.line_user_id, 'red');

      // 相手へ
      if (user.emergency_line_user_id) {
        await pushMessage(
          env,
          user.emergency_line_user_id,
          getQuiet48hPartnerMessage(user.display_name)
        );
        console.log(`Sent quiet notice to partner: ${user.emergency_line_user_id}`);
      }

      // 外部Webhookにも通知（設定されている場合）
      await sendEmergencyWebhook(
        env,
        user.line_user_id,
        user.display_name,
        user.emergency_email
      );

      console.log(`Sent 48h quiet notice for user: ${user.line_user_id}`);
    } catch (error) {
      console.error(`Failed to send quiet notice for ${user.line_user_id}:`, error);
    }
  }
}
