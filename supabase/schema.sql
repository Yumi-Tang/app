-- ============================================================
-- Yumi · 云同步表结构（在 Supabase → SQL Editor 里整段执行）
-- 一个用户一行，存整份数据快照；行级权限只允许本人读写。
-- ============================================================

create table if not exists public.app_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

drop policy if exists "yumi_own_select" on public.app_state;
drop policy if exists "yumi_own_insert" on public.app_state;
drop policy if exists "yumi_own_update" on public.app_state;

create policy "yumi_own_select" on public.app_state
  for select using (auth.uid() = user_id);

create policy "yumi_own_insert" on public.app_state
  for insert with check (auth.uid() = user_id);

create policy "yumi_own_update" on public.app_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 可选：禁止其它角色直接访问（RLS 已足够，双保险）
revoke all on public.app_state from anon;
grant select, insert, update on public.app_state to authenticated;

-- ------------------------------------------------------------
-- 云端版本历史：每次覆盖 app_state 前留一份旧数据，最近保留 20 份
-- ------------------------------------------------------------
create table if not exists public.app_state_history (
  id         bigserial primary key,
  user_id    uuid        not null references auth.users (id) on delete cascade,
  data       jsonb       not null,
  created_at timestamptz not null default now()
);

create index if not exists app_state_history_user_idx
  on public.app_state_history (user_id, id desc);

alter table public.app_state_history enable row level security;

drop policy if exists "yumi_his_select" on public.app_state_history;
drop policy if exists "yumi_his_insert" on public.app_state_history;
drop policy if exists "yumi_his_delete" on public.app_state_history;

create policy "yumi_his_select" on public.app_state_history
  for select using (auth.uid() = user_id);

create policy "yumi_his_insert" on public.app_state_history
  for insert with check (auth.uid() = user_id);

create policy "yumi_his_delete" on public.app_state_history
  for delete using (auth.uid() = user_id);

revoke all on public.app_state_history from anon;
grant select, insert, delete on public.app_state_history to authenticated;
grant usage, select on sequence public.app_state_history_id_seq to authenticated;

-- ------------------------------------------------------------
-- 配置提示
-- 1) Authentication → Providers → Email 保持开启
-- 2) 想注册后立刻能用：Authentication → Sign In / Providers →
--    关闭 "Confirm email"（或用邮箱确认流程）
-- 3) Settings → API 里复制 Project URL 与 anon public key，
--    填进 js/core/env.js（推荐，用户打开即可登录）
--    或 App 的「设置 → 云同步」手动填写
-- ------------------------------------------------------------