import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Profile, ActivityLog, ActionType, UserStatus, Env, MoodType, MoodLog } from '../types';

// Supabaseクライアントを作成
export function createSupabaseClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
}

// ユーザープロフィールを取得
export async function getProfile(
  supabase: SupabaseClient,
  lineUserId: string
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('line_user_id', lineUserId)
    .single();

  if (error && error.code !== 'PGRST116') {
    console.error('Error fetching profile:', error);
    throw error;
  }

  return data;
}

// ユーザープロフィールを作成
export async function createProfile(
  supabase: SupabaseClient,
  lineUserId: string,
  displayName: string | null
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      line_user_id: lineUserId,
      display_name: displayName,
      last_active_at: new Date().toISOString(),
      streak_count: 0,
      status: 'green',
    })
    .select()
    .single();

  if (error) {
    console.error('Error creating profile:', error);
    throw error;
  }

  return data;
}

// 活動を記録し、プロフィールを更新
export async function recordActivity(
  supabase: SupabaseClient,
  lineUserId: string,
  actionType: ActionType
): Promise<{ profile: Profile; isNewStreak: boolean }> {
  const now = new Date();
  const profile = await getProfile(supabase, lineUserId);

  if (!profile) {
    throw new Error('Profile not found');
  }

  // 活動ログを挿入
  const { error: logError } = await supabase.from('activity_logs').insert({
    line_user_id: lineUserId,
    action_type: actionType,
  });

  if (logError) {
    console.error('Error inserting activity log:', logError);
    throw logError;
  }

  // ストリーク計算（外出の場合のみカウント）
  let newStreakCount = profile.streak_count;
  let isNewStreak = false;

  if (actionType === 'went_out') {
    const lastActive = new Date(profile.last_active_at);
    const hoursSinceLastActive = (now.getTime() - lastActive.getTime()) / (1000 * 60 * 60);

    // 24時間以内の再報告なら連続記録を維持、それ以外はリセット
    if (hoursSinceLastActive <= 48) {
      newStreakCount = profile.streak_count + 1;
    } else {
      newStreakCount = 1;
    }

    // 特定の連続日数に達したかチェック
    isNewStreak = [3, 7, 14, 30].includes(newStreakCount);
  }

  // プロフィールを更新
  const { data: updatedProfile, error: updateError } = await supabase
    .from('profiles')
    .update({
      last_active_at: now.toISOString(),
      streak_count: newStreakCount,
      status: 'green',
    })
    .eq('line_user_id', lineUserId)
    .select()
    .single();

  if (updateError) {
    console.error('Error updating profile:', updateError);
    throw updateError;
  }

  return { profile: updatedProfile, isNewStreak };
}

// 無反応ユーザーを取得（24時間以上、48時間未満）
export async function getInactiveUsers24h(
  supabase: SupabaseClient
): Promise<Profile[]> {
  const now = new Date();
  const hours24Ago = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const hours48Ago = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .lt('last_active_at', hours24Ago.toISOString())
    .gte('last_active_at', hours48Ago.toISOString())
    .eq('status', 'green');

  if (error) {
    console.error('Error fetching inactive users (24h):', error);
    throw error;
  }

  return data || [];
}

// 無反応ユーザーを取得（48時間以上）
export async function getInactiveUsers48h(
  supabase: SupabaseClient
): Promise<Profile[]> {
  const now = new Date();
  const hours48Ago = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .lt('last_active_at', hours48Ago.toISOString())
    .in('status', ['green', 'yellow']);

  if (error) {
    console.error('Error fetching inactive users (48h):', error);
    throw error;
  }

  return data || [];
}

// ユーザーステータスを更新
export async function updateUserStatus(
  supabase: SupabaseClient,
  lineUserId: string,
  status: UserStatus
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ status })
    .eq('line_user_id', lineUserId);

  if (error) {
    console.error('Error updating user status:', error);
    throw error;
  }
}

// ペアリングコードを生成・保存
export async function generatePairingCode(
  supabase: SupabaseClient,
  lineUserId: string
): Promise<string> {
  // 6桁のランダムコードを生成
  const code = Math.floor(100000 + Math.random() * 900000).toString();

  const { error } = await supabase
    .from('profiles')
    .update({ pairing_code: code })
    .eq('line_user_id', lineUserId);

  if (error) {
    console.error('Error generating pairing code:', error);
    throw error;
  }

  return code;
}

// ペアリングコードでユーザーを検索
export async function findUserByPairingCode(
  supabase: SupabaseClient,
  code: string
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('pairing_code', code)
    .single();

  if (error && error.code !== 'PGRST116') {
    console.error('Error finding user by pairing code:', error);
    throw error;
  }

  return data;
}

// 家族として登録（ペアリング完了）
export async function linkFamilyMember(
  supabase: SupabaseClient,
  targetUserId: string,
  familyLineUserId: string
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({
      emergency_line_user_id: familyLineUserId,
      pairing_code: null, // コードをクリア
    })
    .eq('line_user_id', targetUserId);

  if (error) {
    console.error('Error linking family member:', error);
    throw error;
  }
}

// 気分を記録
export async function recordMood(
  supabase: SupabaseClient,
  fromUserId: string,
  toUserId: string,
  mood: MoodType
): Promise<MoodLog> {
  const { data, error } = await supabase
    .from('mood_logs')
    .insert({
      from_user_id: fromUserId,
      to_user_id: toUserId,
      mood,
    })
    .select()
    .single();

  if (error) {
    console.error('Error recording mood:', error);
    throw error;
  }

  return data;
}

// 見守り対象のユーザーを取得（家族が誰を見守っているか）
export async function getWatchedUser(
  supabase: SupabaseClient,
  familyUserId: string
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('emergency_line_user_id', familyUserId)
    .single();

  if (error && error.code !== 'PGRST116') {
    console.error('Error fetching watched user:', error);
    throw error;
  }

  return data;
}
