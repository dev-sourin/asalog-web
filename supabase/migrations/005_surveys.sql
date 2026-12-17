-- 2026-12-18 追加：朝の傾向アンケート（登録時の1分アンケート）
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください。
create table if not exists public.surveys (
  user_id     uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  answers     jsonb not null default '{}'::jsonb,
  code        text not null default '' check (code in ('', 'EFS', 'EFW', 'ELS', 'ELW', 'NFS', 'NFW', 'NLS', 'NLW')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.surveys_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists surveys_before_write on public.surveys;
create trigger surveys_before_write before insert or update on public.surveys
  for each row execute function public.surveys_before_write();

-- 本人は読み書き、管理者は集計のために読める
alter table public.surveys enable row level security;
drop policy if exists "surveys own" on public.surveys;
create policy "surveys own" on public.surveys for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "surveys admin read" on public.surveys;
create policy "surveys admin read" on public.surveys for select to authenticated
  using (public.is_admin(auth.uid()));
