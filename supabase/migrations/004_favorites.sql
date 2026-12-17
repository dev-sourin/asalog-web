-- 2026-12-17 追加：「いつもの朝ごはん」（各自がよく食べる朝ごはんの登録）
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください。
create table if not exists public.favorites (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 20),
  foods       text[] not null default '{}' check (cardinality(foods) <= 20),
  other       text not null default '' check (char_length(other) <= 60),
  maker       text not null default '',
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists favorites_user_idx on public.favorites (user_id, sort);

-- 1人12件まで
create or replace function public.favorites_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  if (select count(*) from public.favorites where user_id = new.user_id) >= 12 then
    raise exception 'いつもの朝ごはんは12件まで登録できます';
  end if;
  return new;
end $$;
drop trigger if exists favorites_limit on public.favorites;
create trigger favorites_limit before insert on public.favorites
  for each row execute function public.favorites_limit();

-- 本人だけが読み書きできる（管理者も見られない）
alter table public.favorites enable row level security;
drop policy if exists "favorites own" on public.favorites;
create policy "favorites own" on public.favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
