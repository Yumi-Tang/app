/* env.js — 内置云同步配置（部署前填这里，装好 App 就能直接注册 / 登录）
 *
 * 填法：
 *   1. 在 supabase.com 新建项目，打开 SQL Editor 执行 supabase/schema.sql
 *   2. Project Settings → API，复制 Project URL 与 anon public key
 *   3. 粘贴到下面两个字段，重新部署即可
 *
 * 留空时自动退回到「我的 → 设置 → 云同步」里手动填写。
 * 注意：anon key 是公开密钥（会随前端代码下发），真正的数据隔离由数据库
 *      的行级权限（RLS）保证 —— 每个人只能读写自己的行。
 */
export const SUPABASE = {
  url: '',
  key: ''
};

export function hasBuiltin() {
  return !!(SUPABASE.url && SUPABASE.key);
}
