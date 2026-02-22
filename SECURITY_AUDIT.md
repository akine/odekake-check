# セキュリティ監査レポート - odekake-check

**監査対象**: LINE Bot（Cloudflare Workers + Hono + Supabase）  
**監査日時**: 2026-02-22  
**監査者**: セキュリティ専門家（ペネトレーションテスター視点）

## 🚨 発見された脆弱性

### CRITICAL - 重大な脆弱性

#### 1. 未認証テストエンドポイントによる緊急通知悪用

**ファイル**: `src/index.ts` 行16-42  
**重要度**: CRITICAL

**脆弱性の詳細**:
`/test-alert?user_id=xxx` エンドポイントが認証なしで公開されており、攻撃者が任意のユーザーIDで緊急通知を発火できる。

**攻撃シナリオ**:
```
GET /test-alert?user_id=U1234567890abcdef
```
- 攻撃者が任意のLINE User IDを指定して緊急通知を送信可能
- 高齢者本人と家族に「48時間無反応」の偽アラートを送信
- 家族に不必要な心配や混乱を引き起こす
- サービスの信頼性を著しく損なう

**影響**:
- 虚偽の緊急通知による社会的混乱
- 家族関係への悪影響
- サービス拒否攻撃の可能性

**修正案**:
```typescript
// 管理者認証を追加
const adminToken = c.req.header('X-Admin-Token');
if (!adminToken || adminToken !== c.env.ADMIN_SECRET) {
  return c.json({ error: 'Unauthorized' }, 401);
}

// または本番環境では完全に削除
if (c.env.ENVIRONMENT === 'production') {
  return c.json({ error: 'Endpoint disabled in production' }, 403);
}
```

---

### HIGH - 高リスク脆弱性

#### 2. ペアリングコードの推測可能性

**ファイル**: `src/services/supabase.ts` 行185-187  
**重要度**: HIGH

**脆弱性の詳細**:
ペアリングコードが6桁の数値のみで生成され、攻撃者による総当たり攻撃が現実的。

```typescript
const code = Math.floor(100000 + Math.random() * 900000).toString();
```

**攻撃シナリオ**:
- 攻撃者が100000〜999999の範囲でペアリングコードを総当たり
- 有効なコードを発見した場合、他人の家族として登録可能
- 見守り対象者の個人情報（活動状況、気分）にアクセス
- 偽の家族として緊急通知を受信

**影響**:
- 個人情報の不正取得
- なりすまし攻撃による信頼関係の破綻
- プライバシー侵害

**修正案**:
```typescript
// より強固なコード生成
export async function generatePairingCode(
  supabase: SupabaseClient,
  lineUserId: string
): Promise<string> {
  // 英数字混合でエントロピーを向上
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  
  // 有効期限を設定（24時間）
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  
  await supabase
    .from('profiles')
    .update({ 
      pairing_code: code,
      pairing_code_expires_at: expiresAt.toISOString()
    })
    .eq('line_user_id', lineUserId);
    
  return code;
}
```

#### 3. Supabaseセキュリティ設定の不備

**ファイル**: `src/services/supabase.ts` 行8  
**重要度**: HIGH

**脆弱性の詳細**:
SUPABASE_ANON_KEYを使用してクライアント生成。Row Level Security（RLS）の設定状況が不明。

```typescript
export function createSupabaseClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
}
```

**攻撃シナリオ**:
- RLSが適切に設定されていない場合、匿名キーで全テーブルにアクセス可能
- 他ユーザーのプロファイル、活動ログ、気分データの閲覧
- 不正なデータ操作や削除

**影響**:
- 全利用者の個人情報漏洩
- データベース全体の破壊

**修正案**:
```sql
-- Supabase側でRLSを有効化
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE mood_logs ENABLE ROW LEVEL SECURITY;

-- プロファイルは本人のみアクセス可能
CREATE POLICY "Users can only see own profile" ON profiles
FOR ALL USING (line_user_id = current_setting('app.current_user'));

-- 活動ログも本人のみ
CREATE POLICY "Users can only access own logs" ON activity_logs
FOR ALL USING (line_user_id = current_setting('app.current_user'));
```

---

### MEDIUM - 中リスク脆弱性

#### 4. 入力バリデーション不備

**ファイル**: `src/handlers/webhook.ts` 行162-174  
**重要度**: MEDIUM

**脆弱性の詳細**:
ペアリングコード入力時のバリデーションが不十分。

**攻撃シナリオ**:
```
見守り '; DROP TABLE profiles; --
見守り <script>alert('xss')</script>
```

**影響**:
- SQLインジェクション攻撃の可能性（Supabaseでは限定的）
- アプリケーション異常動作

**修正案**:
```typescript
// 厳密なバリデーション追加
const code = text.replace(/^見守り\s*/, '').trim();
if (!code || !/^[A-Z0-9]{6,8}$/.test(code)) {
  replyText = '正しい形式のコードを入力してください。\n例：見守り ABC123';
  return;
}
```

#### 5. エラーハンドリングでの情報漏洩

**ファイル**: 複数ファイル（例: `src/services/line.ts` 行55）  
**重要度**: MEDIUM

**脆弱性の詳細**:
エラーメッセージに詳細情報が含まれ、内部構造が漏洩する可能性。

**修正案**:
```typescript
if (!response.ok) {
  const error = await response.text();
  console.error('Error sending reply:', error); // ログのみ
  throw new Error('Failed to send message'); // 汎用エラー
}
```

#### 6. テキスト処理の非厳密なパターンマッチング

**ファイル**: `src/handlers/webhook.ts` 行105-130  
**重要度**: MEDIUM

**脆弱性の詳細**:
`includes()` を使った曖昧なパターンマッチングにより、意図しない動作の可能性。

**攻撃シナリオ**:
```
"今日は家で元気にSQLインジェクション攻撃を行いました"
→ "家で元気" にマッチして在宅記録される
```

**修正案**:
```typescript
// 厳密なパターンマッチング
const normalizedText = text.toLowerCase().trim();
if (normalizedText === '外出' || normalizedText === '外に出た') {
  // 処理
} else if (normalizedText === '在宅' || normalizedText === '家にいる') {
  // 処理
}
```

---

### LOW - 低リスク脆弱性

#### 7. 外部Webhook送信のセキュリティ不備

**ファイル**: `src/services/line.ts` 行97-115  
**重要度**: LOW

**脆弱性の詳細**:
EMERGENCY_WEBHOOK_URLへの送信時に認証ヘッダーなし。

**修正案**:
```typescript
// 認証ヘッダーを追加
const response = await fetch(env.EMERGENCY_WEBHOOK_URL, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${env.WEBHOOK_SECRET}`,
    'X-Signature': await generateWebhookSignature(body, env.WEBHOOK_SECRET)
  },
  body: JSON.stringify(payload),
});
```

#### 8. LINE署名検証のタイミング攻撃耐性

**ファイル**: `src/services/line.ts` 行25  
**重要度**: LOW

**脆弱性の詳細**:
文字列比較でタイミング攻撃の可能性（現実的ではないが理論的リスク）。

**修正案**:
```typescript
// 定数時間比較
function safeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

return safeEquals(signature, expectedSignature);
```

---

### INFO - 情報レベル

#### 9. Cronジョブの実行頻度

**ファイル**: `wrangler.toml` 行6  
**重要度**: INFO

**設定確認**:
毎時実行（`"0 * * * *"`）は適切だが、負荷とコストを考慮して調整を検討。

#### 10. 環境変数の管理

**ファイル**: `wrangler.toml` 行8-13  
**重要度**: INFO

**推奨事項**:
秘密情報がコードベースに含まれていないことを確認済み。適切にWrangler secretsで管理されている。

---

## 🛡️ 総合的なセキュリティ推奨事項

### 即座に対応すべき項目（CRITICAL）
1. **`/test-alert`エンドポイントの削除または認証追加**

### 早急に対応すべき項目（HIGH）
1. **ペアリングコードのセキュリティ強化**
2. **SupabaseのRLS設定確認・有効化**

### 計画的に対応すべき項目（MEDIUM/LOW）
1. **入力バリデーションの強化**
2. **エラーハンドリングの改善**
3. **テキスト処理の厳密化**
4. **外部Webhook認証の追加**

### セキュリティ運用の強化
1. **定期的なセキュリティ監査の実施**
2. **侵入検知システムの導入検討**
3. **ログ監視の強化**
4. **インシデント対応計画の策定**

---

**監査完了**  
発見された脆弱性の修正により、アプリケーションのセキュリティレベルを大幅に向上させることができます。特にCRITICALレベルの問題は直ちに対応することを強く推奨します。