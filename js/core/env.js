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
  url: 'https://jjzpofxuifhvmcggqxun.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpqenBvZnh1aWZodm1jZ2dxeHVuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1Njc0ODIsImV4cCI6MjExMjE0MzQ4Mn0.o6q59TwZhVrWD2aj8LVROMnDj_757KKxI-KDZcWWnh8'
};

export function hasBuiltin() {
  return !!(SUPABASE.url && SUPABASE.key);
}
