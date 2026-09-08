import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Profile, ActivityLog, ActionType, UserStatus, Env, MoodType, MoodLog } from '../types';
import { computeNextStreak, type StreakResult } from '../utils/streak';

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
): Promise<{ profile: Profile; streak: StreakResult }> {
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

  // 連続日数を計算する。
  // 「おでかけ」だけでなく「おうち」も数える ―― 大事なのは外に出たことではなく、
  // 今日も相手に一声かけたこと。
  const streak = computeNextStreak(
    new Date(profile.last_active_at),
    now,
    profile.streak_count
  );

  // プロフィールを更新
  const { data: updatedProfile, error: updateError } = await supabase
    .from('profiles')
    .update({
      last_active_at: now.toISOString(),
      streak_count: streak.streak,
      status: 'green',
    })
    .eq('line_user_id', lineUserId)
    .select()
    .single();

  if (updateError) {
    console.error('Error updating profile:', updateError);
    throw updateError;
  }

  return { profile: updatedProfile, streak };
}

// 直近の活動ログを1件取得（相手のようすを見るときに使う）
export async function getLastActivity(
  supabase: SupabaseClient,
  lineUserId: string
): Promise<ActivityLog | null> {
  const { data, error } = await supabase
    .from('activity_logs')
    .select('*')
    .eq('line_user_id', lineUserId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching last activity:', error);
    return null;
  }

  return data;
}

// 直近に届いた気持ちを1件取得
export async function getLatestMood(
  supabase: SupabaseClient,
  fromUserId: string,
  toUserId: string
): Promise<MoodLog | null> {
  const { data, error } = await supabase
    .from('mood_logs')
    .select('*')
    .eq('from_user_id', fromUserId)
    .eq('to_user_id', toUserId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching latest mood:', error);
    return null;
  }

  return data;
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
  // 英数字混合8文字でエントロピーを向上（36^8 = 約2.8兆通り）
  const chars = 'ABCDEFGHIJKLMNPQRSTUVWXYZ23456789'; // 紛らわしい文字を除外
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const { error } = await supabase
    .from('profiles')
    .update({
      pairing_code: code,
      pairing_code_expires_at: expiresAt.toISOString(),
    })
    .eq('line_user_id', lineUserId);

  if (error) {
    console.error('Error generating pairing code:', error);
    throw error;
  }

  return code;
}

// ペアリングコードでユーザーを検索（有効期限チェック付き）
export async function findUserByPairingCode(
  supabase: SupabaseClient,
  code: string
): Promise<Profile | null> {
  // 入力バリデーション：8文字の英数字のみ許可
  if (!code || !/^[A-Z0-9]{8}$/.test(code)) {
    return null;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('pairing_code', code)
    .single();

  if (error && error.code !== 'PGRST116') {
    console.error('Error finding user by pairing code:', error);
    throw error;
  }

  // ユーザーが見つからない場合
  if (!data) {
    return null;
  }

  // 有効期限切れならコードを捨てて、見つからなかったことにする
  if (data.pairing_code_expires_at) {
    const expiresAt = new Date(data.pairing_code_expires_at);

    if (new Date() > expiresAt) {
      await supabase
        .from('profiles')
        .update({
          pairing_code: null,
          pairing_code_expires_at: null,
        })
        .eq('line_user_id', data.line_user_id);

      return null;
    }
  }

  return data;
}

// ペアとして登録（双方向）
//
// もともとは「見守られる人 → 見守る人」の片方向リンクだった。
// ふたりで使うぶんには、どちらから報告しても相手に届かないと意味がないので、
// 両方の行がおたがいを指すようにする。
export async function linkPartners(
  supabase: SupabaseClient,
  userIdA: string,
  userIdB: string
): Promise<void> {
  const { error: errorA } = await supabase
    .from('profiles')
    .update({
      emergency_line_user_id: userIdB,
      pairing_code: null,
      pairing_code_expires_at: null,
    })
    .eq('line_user_id', userIdA);

  if (errorA) {
    console.error('Error linking partner (A -> B):', errorA);
    throw errorA;
  }

  const { error: errorB } = await supabase
    .from('profiles')
    .update({
      emergency_line_user_id: userIdA,
      pairing_code: null,
      pairing_code_expires_at: null,
    })
    .eq('line_user_id', userIdB);

  if (errorB) {
    console.error('Error linking partner (B -> A):', errorB);
    throw errorB;
  }
}

// 片方向のまま残っている古いペアを、そっと双方向に直す。
//
// 旧実装の linkFamilyMember は「コードを発行した側」の行にしか相手を書かなかった。
// つまり壊れているのは「コードを入力した側」で、その人の emergency_line_user_id は
// 空のまま。放っておくとその人の報告も気持ちも誰にも届かない。
//
// どちらの側から呼ばれても直るように、両方向を見る。
// 何度呼んでも安全。戻り値は確定したペアの相手（いなければ null）。
export async function ensureMutualLink(
  supabase: SupabaseClient,
  profile: Profile
): Promise<string | null> {
  const partnerId = profile.emergency_line_user_id;

  // --- 自分の行に相手が入っている場合：相手が自分を向いているか確かめる ---
  if (partnerId) {
    const partner = await getProfile(supabase, partnerId);

    // 相手がまだこのボットを使っていない、またはすでに正しく張れている
    if (!partner || partner.emergency_line_user_id === profile.line_user_id) {
      return partnerId;
    }
    // 相手が第三者を向いているなら触らない（勝手に奪わない）
    if (partner.emergency_line_user_id) {
      console.log('Skipped mutual link: partner points elsewhere');
      return partnerId;
    }

    const { error } = await supabase
      .from('profiles')
      .update({ emergency_line_user_id: profile.line_user_id })
      .eq('line_user_id', partnerId)
      .is('emergency_line_user_id', null);

    if (error) {
      console.error('Error repairing mutual link (forward):', error);
    }
    return partnerId;
  }

  // --- 自分の行が空の場合：自分を指している人がいれば、そちらを向く ---
  const owner = await getWatchedUser(supabase, profile.line_user_id);
  if (owner) {
    const { error } = await supabase
      .from('profiles')
      .update({ emergency_line_user_id: owner.line_user_id })
      .eq('line_user_id', profile.line_user_id)
      .is('emergency_line_user_id', null);

    if (error) {
      console.error('Error repairing mutual link (backward):', error);
      return null;
    }
    return owner.line_user_id;
  }

  // --- どこにも紐づいていない場合：使っているのがふたりだけなら黙って結ぶ ---
  //
  // このボットの利用者はふたりしかいない。それならコードを発行して伝えて
  // 入力してもらう、という手順は相手に手間をかけるだけで何も守っていない。
  // プロフィールがちょうど2件のときに限って自動でペアにする。
  // 3件以上あるときは誰と結ぶべきか決められないので何もしない。
  const candidate = await findSoleOtherProfile(supabase, profile.line_user_id);
  if (!candidate) return null;

  await linkPartners(supabase, profile.line_user_id, candidate.line_user_id);
  console.log('Auto-paired the only two profiles');
  return candidate.line_user_id;
}

// 自分以外のプロフィールが「ちょうど1件」のときだけ、その1件を返す。
// 2件以上あれば null（勝手に選ばない）。
async function findSoleOtherProfile(
  supabase: SupabaseClient,
  lineUserId: string
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .neq('line_user_id', lineUserId)
    .limit(2);

  if (error) {
    console.error('Error looking for the other profile:', error);
    return null;
  }

  if (!data || data.length !== 1) {
    console.log(`Auto-pair skipped: ${data?.length ?? 0} other profiles`);
    return null;
  }

  return data[0];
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

// 自分を相手として登録している人を取得（旧・片方向リンクの救済用）
export async function getWatchedUser(
  supabase: SupabaseClient,
  partnerUserId: string
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('emergency_line_user_id', partnerUserId)
    .limit(1)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') {
    console.error('Error fetching linked user:', error);
    throw error;
  }

  return data;
}
