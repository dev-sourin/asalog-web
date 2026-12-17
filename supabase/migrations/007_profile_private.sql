-- 2026-12-18 追加：所属（大学生・社会人・その他）と大学名。本人と管理者だけが見られる
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください（何度実行しても大丈夫です）。
create table if not exists public.profile_private (
  user_id      uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  affiliation  text not null default '' check (affiliation in ('', 'student', 'worker', 'other')),
  university   text not null default '' check (char_length(university) <= 60),
  updated_at   timestamptz not null default now()
);

create or replace function public.profile_private_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  if new.affiliation <> 'student' then new.university := ''; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists profile_private_before_write on public.profile_private;
create trigger profile_private_before_write before insert or update on public.profile_private
  for each row execute function public.profile_private_before_write();

-- 本人は読み書き、管理者は読むだけ。ほかのメンバーには見えない
alter table public.profile_private enable row level security;
drop policy if exists "profile_private own" on public.profile_private;
create policy "profile_private own" on public.profile_private for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "profile_private admin read" on public.profile_private;
create policy "profile_private admin read" on public.profile_private for select to authenticated
  using (public.is_admin(auth.uid()));
