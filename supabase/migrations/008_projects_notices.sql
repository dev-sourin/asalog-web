-- 2026-12-18 追加：プロジェクト（エントリー→運営が承認）、お知らせ配信、スマホ通知
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください（何度実行しても大丈夫です）。

-- ========== プロジェクト ==========
create table if not exists public.projects (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 40),
  description  text not null default '' check (char_length(description) <= 1000),
  status       text not null default 'open' check (status in ('open', 'closed', 'hidden')),
  only_students boolean not null default false,
  created_at   timestamptz not null default now()
);

create table if not exists public.project_entries (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  message     text not null default '' check (char_length(message) <= 300),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  primary key (project_id, user_id)
);
create index if not exists project_entries_user_idx on public.project_entries (user_id);

-- エントリーは本人名義・審査中で始まる。募集中のプロジェクトにだけエントリーできる
create or replace function public.project_entries_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare pr public.projects;
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.status := 'pending';
    new.decided_at := null;
    new.created_at := now();
    select * into pr from public.projects where id = new.project_id;
    if pr.id is null or pr.status <> 'open' then raise exception 'このプロジェクトは募集していません'; end if;
    if not public.is_active(auth.uid()) then raise exception '参加が承認されてからエントリーできます'; end if;
    if pr.only_students and not exists (
      select 1 from public.profile_private v where v.user_id = auth.uid() and v.affiliation = 'student') then
      raise exception 'このプロジェクトは大学生向けです。プロフィールの「いまの立場」を大学生にしてからエントリーしてください';
    end if;
  else
    -- 更新は管理者による審査だけ（本人は取り消し＝削除のみ）
    if not public.is_admin(auth.uid()) then raise exception '変更できません'; end if;
    new.user_id := old.user_id; new.project_id := old.project_id;
    new.message := old.message; new.created_at := old.created_at;
    if new.status is distinct from old.status then new.decided_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists project_entries_before_write on public.project_entries;
create trigger project_entries_before_write before insert or update on public.project_entries
  for each row execute function public.project_entries_before_write();

alter table public.projects enable row level security;
drop policy if exists "projects read" on public.projects;
create policy "projects read" on public.projects for select to authenticated
  using ((public.is_active(auth.uid()) and status <> 'hidden') or public.is_admin(auth.uid()));
drop policy if exists "projects admin write" on public.projects;
create policy "projects admin write" on public.projects for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

alter table public.project_entries enable row level security;
drop policy if exists "entries read" on public.project_entries;
create policy "entries read" on public.project_entries for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));
drop policy if exists "entries insert own" on public.project_entries;
create policy "entries insert own" on public.project_entries for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "entries admin update" on public.project_entries;
create policy "entries admin update" on public.project_entries for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
drop policy if exists "entries delete" on public.project_entries;
create policy "entries delete" on public.project_entries for delete to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

-- ========== お知らせ ==========
-- 対象の指定は「すべて満たす人」に届く（空欄の条件は絞り込まない）
create table if not exists public.announcements (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (char_length(title) between 1 and 60),
  body            text not null default '' check (char_length(body) <= 2000),
  target_aff      text[] not null default '{}' check (target_aff <@ array['student', 'worker', 'other']::text[]),
  target_uni      text not null default '' check (char_length(target_uni) <= 60),
  target_project  uuid references public.projects (id) on delete set null,
  push            boolean not null default false,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);

-- 宛先の判定（uid を指定する版は送信用の関数だけが使える）
create or replace function public.announcement_matches(a public.announcements, uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active(uid)
    and (cardinality(a.target_aff) = 0 or exists (
          select 1 from public.profile_private v where v.user_id = uid and v.affiliation = any (a.target_aff)))
    and (a.target_uni = '' or exists (
          select 1 from public.profile_private v where v.user_id = uid
            and v.university <> '' and v.university ilike '%' || a.target_uni || '%'))
    and (a.target_project is null or exists (
          select 1 from public.project_entries e where e.user_id = uid
            and e.project_id = a.target_project and e.status = 'approved'));
$$;
revoke all on function public.announcement_matches(public.announcements, uuid) from public, anon, authenticated;
grant execute on function public.announcement_matches(public.announcements, uuid) to service_role;

-- 自分あてかどうか（ほかの人の所属は調べられない）
create or replace function public.announcement_for_me(a public.announcements)
returns boolean language sql stable security definer set search_path = public as $$
  select public.announcement_matches(a, auth.uid());
$$;

create or replace function public.announcements_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  new.target_uni := btrim(new.target_uni);
  return new;
end $$;
drop trigger if exists announcements_before_insert on public.announcements;
create trigger announcements_before_insert before insert on public.announcements
  for each row execute function public.announcements_before_insert();

alter table public.announcements enable row level security;
drop policy if exists "announcements read" on public.announcements;
create policy "announcements read" on public.announcements for select to authenticated
  using (public.is_admin(auth.uid()) or public.announcement_for_me(announcements));
drop policy if exists "announcements admin write" on public.announcements;
create policy "announcements admin write" on public.announcements for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create table if not exists public.announcement_reads (
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  read_at          timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcement_reads enable row level security;
drop policy if exists "reads own" on public.announcement_reads;
create policy "reads own" on public.announcement_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "reads admin" on public.announcement_reads;
create policy "reads admin" on public.announcement_reads for select to authenticated
  using (public.is_admin(auth.uid()));

-- ========== スマホ通知（Web Push） ==========
create table if not exists public.push_subscriptions (
  endpoint    text primary key check (char_length(endpoint) <= 1000 and endpoint like 'https://%'),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  p256dh      text not null check (char_length(p256dh) <= 200),
  auth        text not null check (char_length(auth) <= 100),
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create or replace function public.push_subscriptions_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  return new;
end $$;
drop trigger if exists push_subscriptions_before_write on public.push_subscriptions;
create trigger push_subscriptions_before_write before insert or update on public.push_subscriptions
  for each row execute function public.push_subscriptions_before_write();
alter table public.push_subscriptions enable row level security;
drop policy if exists "push own" on public.push_subscriptions;
create policy "push own" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 通知用の鍵。秘密鍵はだれも読めない（送信用の関数だけが読む）
create table if not exists public.push_config (
  id           int primary key default 1 check (id = 1),
  public_key   text not null,
  private_key  text not null,
  subject      text not null,
  created_at   timestamptz not null default now()
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create or replace function public.push_public_key()
returns text language sql stable security definer set search_path = public as $$
  select public_key from public.push_config where id = 1;
$$;

-- 管理者が最初に一度だけ鍵を登録する（上書きはしない）
create or replace function public.set_push_keys(pub text, priv text, subj text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(auth.uid()) then raise exception '管理者だけが設定できます'; end if;
  if char_length(pub) > 200 or char_length(priv) > 100 or char_length(subj) > 200 then raise exception '鍵の形式が正しくありません'; end if;
  insert into public.push_config (id, public_key, private_key, subject) values (1, pub, priv, subj)
  on conflict (id) do nothing;
end $$;
revoke all on function public.set_push_keys(text, text, text) from public, anon;
grant execute on function public.set_push_keys(text, text, text) to authenticated;

-- お知らせの宛先（送信用の関数だけが使う）
create or replace function public.announcement_targets(aid uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p, public.announcements a
  where a.id = aid and public.announcement_matches(a, p.id);
$$;
revoke all on function public.announcement_targets(uuid) from public, anon, authenticated;
grant execute on function public.announcement_targets(uuid) to service_role;
