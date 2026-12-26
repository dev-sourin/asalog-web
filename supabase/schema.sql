-- =====================================================================
-- あさログ  Supabase スキーマ
-- Supabase の「SQL Editor」にこのファイルの中身を全部貼り付けて「Run」してください。
-- 何度実行しても壊れないように書いてあります（再実行で設定を上書き）。
-- =====================================================================

-- ---------- テーブル ----------

-- アプリ全体の設定（1行だけ）
create table if not exists public.app_config (
  id          int primary key default 1 check (id = 1),
  approval    text not null default 'auto' check (approval in ('auto', 'manual')),
  group_name  text not null default '' check (char_length(group_name) <= 24),
  welcome     text not null default '' check (char_length(welcome) <= 300),
  updated_at  timestamptz not null default now()
);
insert into public.app_config (id) values (1) on conflict (id) do nothing;

-- 参加者のプロフィール（auth.users と 1対1）
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  nickname            text not null check (char_length(nickname) between 1 and 20),
  bio                 text not null default '' check (char_length(bio) <= 60),
  color               text not null default '#E07B5A' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  default_vis         text not null default 'public' check (default_vis in ('public', 'private')),
  default_hide_photo  boolean not null default false,
  status              text not null default 'pending' check (status in ('pending', 'active', 'blocked')),
  role                text not null default 'member' check (role in ('member', 'admin')),
  agreed_at           timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- あさタイプ診断の結果（migration 003）
alter table public.profiles add column if not exists type_code text not null default '';
alter table public.profiles drop constraint if exists profiles_type_code_check;
alter table public.profiles add constraint profiles_type_code_check check (type_code in ('', 'EFS', 'EFW', 'ELS', 'ELW', 'NFS', 'NFW', 'NLS', 'NLW'));

-- 朝の記録（1人1日1件）
create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  author        uuid not null references public.profiles (id) on delete cascade,
  date          date not null,
  visibility    text not null default 'public' check (visibility in ('public', 'private')),
  skipped       boolean not null default false,
  menu          text not null default '' check (char_length(menu) <= 80),
  bed           text not null default '' check (bed = '' or bed ~ '^[0-2][0-9]:[0-5][0-9]$'),
  wake          text not null default '' check (wake = '' or wake ~ '^[0-2][0-9]:[0-5][0-9]$'),
  bft           text not null default '' check (bft = '' or bft ~ '^[0-2][0-9]:[0-5][0-9]$'),
  sleep_min     int check (sleep_min between 0 and 1440),
  maker         text not null default '',
  tags          text[] not null default '{}',
  balance       text[] not null default '{}',
  feel          text not null default '',
  place         text not null default '',
  with_whom     text not null default '',
  dur           text not null default '',
  sat           text not null default '',
  mood          text not null default '',
  note          text not null default '' check (char_length(note) <= 300),
  photo_path    text,
  photo_hidden  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (author, date)
);
create index if not exists posts_date_idx on public.posts (date desc, created_at desc);

-- 「おはよう」リアクション
create table if not exists public.likes (
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- 「いつもの朝ごはん」（migration 004）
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

-- ---------- 判定用の関数（RLS の中で使う） ----------

create or replace function public.is_active(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = uid and status = 'active');
$$;

create or replace function public.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = uid and role = 'admin' and status = 'active');
$$;

-- 投稿が「他の参加者に見えてよい公開投稿」か
create or replace function public.post_is_shared(p public.posts)
returns boolean language sql stable security definer set search_path = public as $$
  select p.visibility = 'public' and public.is_active(p.author);
$$;

-- ---------- トリガー ----------

-- 参加登録時：状態と権限はサーバー側で決める（最初の1人は管理者）
create or replace function public.profiles_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := auth.uid();
  if not exists (select 1 from public.profiles where role = 'admin') then
    new.role := 'admin';
    new.status := 'active';
  else
    new.role := 'member';
    new.status := case when (select approval from public.app_config where id = 1) = 'manual'
                       then 'pending' else 'active' end;
  end if;
  new.created_at := now();
  new.agreed_at := now();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_before_insert on public.profiles;
create trigger profiles_before_insert before insert on public.profiles
  for each row execute function public.profiles_before_insert();

-- プロフィール更新時：状態・権限は管理者しか変えられない
create or replace function public.profiles_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.status is distinct from old.status or new.role is distinct from old.role) then
    if not public.is_admin(auth.uid()) then
      raise exception '状態や権限は管理者だけが変更できます';
    end if;
    if old.id = auth.uid() and new.role <> 'admin' then
      raise exception '自分の管理者権限は外せません';
    end if;
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  new.agreed_at := old.agreed_at;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_before_update on public.profiles;
create trigger profiles_before_update before update on public.profiles
  for each row execute function public.profiles_before_update();

-- 投稿：作者は本人に固定、承認制を切り替えたときの既存参加者も守る
create or replace function public.posts_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.date < date '2020-01-01' or new.date > (now() at time zone 'Asia/Tokyo')::date + 1 then
    raise exception '日付が正しくありません';
  end if;
  if tg_op = 'INSERT' then
    new.author := auth.uid();
    new.created_at := now();
  else
    new.author := old.author;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists posts_before_write on public.posts;
create trigger posts_before_write before insert or update on public.posts
  for each row execute function public.posts_before_write();

-- 設定の更新日時
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists app_config_touch on public.app_config;
create trigger app_config_touch before update on public.app_config
  for each row execute function public.touch_updated_at();

-- ---------- 行レベルセキュリティ（RLS） ----------

alter table public.app_config enable row level security;
alter table public.profiles   enable row level security;
alter table public.posts      enable row level security;
alter table public.likes      enable row level security;

-- app_config：ログインした人は読める／管理者だけ更新
drop policy if exists "config read" on public.app_config;
create policy "config read" on public.app_config for select to authenticated using (true);
drop policy if exists "config admin update" on public.app_config;
create policy "config admin update" on public.app_config for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- profiles
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_admin(auth.uid())
  or (public.is_active(auth.uid()) and status = 'active')
);
drop policy if exists "profiles insert self" on public.profiles;
create policy "profiles insert self" on public.profiles for insert to authenticated
  with check (id = auth.uid());
drop policy if exists "profiles update self or admin" on public.profiles;
create policy "profiles update self or admin" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()))
  with check (id = auth.uid() or public.is_admin(auth.uid()));
drop policy if exists "profiles delete self or admin" on public.profiles;
create policy "profiles delete self or admin" on public.profiles for delete to authenticated
  using (id = auth.uid() or (public.is_admin(auth.uid()) and role <> 'admin'));

-- posts
drop policy if exists "posts read" on public.posts;
create policy "posts read" on public.posts for select to authenticated using (
  author = auth.uid()
  or (public.is_active(auth.uid()) and public.post_is_shared(posts))
  -- 管理者は「自分だけ」の記録も含めて全員の記録（文字データ）を読める。写真は下の Storage 側で本人のみに制限
  or public.is_admin(auth.uid())
);
drop policy if exists "posts insert own" on public.posts;
create policy "posts insert own" on public.posts for insert to authenticated
  with check (public.is_active(auth.uid()));
drop policy if exists "posts update own" on public.posts;
create policy "posts update own" on public.posts for update to authenticated
  using (author = auth.uid() and public.is_active(auth.uid()))
  with check (author = auth.uid());
drop policy if exists "posts delete own or admin" on public.posts;
create policy "posts delete own or admin" on public.posts for delete to authenticated using (
  author = auth.uid()
  or (public.is_admin(auth.uid()) and visibility = 'public')
);

-- likes
drop policy if exists "likes read" on public.likes;
create policy "likes read" on public.likes for select to authenticated using (public.is_active(auth.uid()));
drop policy if exists "likes insert own" on public.likes;
create policy "likes insert own" on public.likes for insert to authenticated with check (
  user_id = auth.uid() and public.is_active(auth.uid())
  and exists (select 1 from public.posts p where p.id = post_id and public.post_is_shared(p))
);
drop policy if exists "likes delete own" on public.likes;
create policy "likes delete own" on public.likes for delete to authenticated using (user_id = auth.uid());

-- ---------- 管理用の関数 ----------

-- 承認制に切り替えるときは、既存の参加者を「参加中」のまま保つ（status は変わらないので何もしない）。
-- 退会：自分のアカウントを丸ごと削除（写真はアプリ側で先に削除する）
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'ログインしていません'; end if;
  if public.is_admin(auth.uid()) and (select count(*) from public.profiles where role = 'admin') = 1
     and (select count(*) from public.profiles) > 1 then
    raise exception '管理者が自分しかいないため退会できません。先に別の人を管理者にしてください';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- 写真の保存場所（Storage） ----------
-- 非公開バケット。写真は「<ユーザーID>/<ファイル名>」に保存し、見るときは署名付きURLを使う。

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "photos insert own folder" on storage.objects;
create policy "photos insert own folder" on storage.objects for insert to authenticated with check (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_active(auth.uid())
);

drop policy if exists "photos read" on storage.objects;
create policy "photos read" on storage.objects for select to authenticated using (
  bucket_id = 'photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (
      public.is_active(auth.uid())
      and exists (
        select 1 from public.posts p
        where p.photo_path = storage.objects.name
          and p.author::text = (storage.foldername(storage.objects.name))[1]
          and p.photo_hidden = false
          and public.post_is_shared(p)
      )
    )
  )
);

drop policy if exists "photos update own" on storage.objects;
create policy "photos update own" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "photos delete own or admin" on storage.objects;
create policy "photos delete own or admin" on storage.objects for delete to authenticated using (
  bucket_id = 'photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin(auth.uid())
  )
);

-- ---------- いつもの朝ごはん（migration 004）の制限とアクセス ----------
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

-- ---------- 朝の傾向アンケート（migration 005） ----------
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

-- ---------- 安全のための制約（migration 006） ----------
alter table public.posts drop constraint if exists posts_photo_owner;
alter table public.posts add constraint posts_photo_owner
  check (photo_path is null or split_part(photo_path, '/', 1) = author::text);

-- ② 入力の上限（大量データの書き込みを防ぐ）
alter table public.posts drop constraint if exists posts_tags_limit;
alter table public.posts add constraint posts_tags_limit check (cardinality(tags) <= 40 and cardinality(balance) <= 10);
alter table public.posts drop constraint if exists posts_short_fields;
alter table public.posts add constraint posts_short_fields check (
  char_length(maker) <= 20 and char_length(feel) <= 5 and char_length(place) <= 20 and char_length(with_whom) <= 20
  and char_length(dur) <= 10 and char_length(sat) <= 5 and char_length(mood) <= 20);
alter table public.surveys drop constraint if exists surveys_answers_size;
alter table public.surveys add constraint surveys_answers_size check (pg_column_size(answers) < 4096);
alter table public.favorites drop constraint if exists favorites_maker_len;
alter table public.favorites add constraint favorites_maker_len check (char_length(maker) <= 20);

-- ---------- 所属（本人と管理者だけ・migration 007） ----------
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

-- ---------- プロジェクト・お知らせ・スマホ通知（migration 008） ----------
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

-- ---------- セキュリティ見直し2（migration 009） ----------
-- ① プロジェクトを削除したとき、そのプロジェクト向けのお知らせが「全員向け」に変わらないよう、一緒に削除する
alter table public.announcements drop constraint if exists announcements_target_project_fkey;
alter table public.announcements add constraint announcements_target_project_fkey
  foreign key (target_project) references public.projects (id) on delete cascade;

-- ② 本人が取り消せるのは「審査中」のエントリーだけ（見送り後に取り消して申し込み直すのを防ぐ）
drop policy if exists "entries delete" on public.project_entries;
create policy "entries delete" on public.project_entries for delete to authenticated
  using ((user_id = auth.uid() and status = 'pending') or public.is_admin(auth.uid()));

-- ③ 既読にできるのは、自分に見えているお知らせだけ
drop policy if exists "reads own" on public.announcement_reads;
create policy "reads own" on public.announcement_reads for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.announcements a where a.id = announcement_id));

-- ④ スマホ通知の宛先は、実在する通知サービス（Apple・Google・Mozilla・Microsoft）のURLだけ。1人10台まで
delete from public.push_subscriptions
  where endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/';
alter table public.push_subscriptions drop constraint if exists push_endpoint_host;
alter table public.push_subscriptions add constraint push_endpoint_host check (
  endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/');
create or replace function public.push_subscriptions_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  if tg_op = 'INSERT' and (select count(*) from public.push_subscriptions where user_id = new.user_id) >= 10 then
    raise exception '通知を受け取れる端末は10台までです';
  end if;
  return new;
end $$;

-- ⑤ 写真のアップロードは1人1000枚まで（大量アップロードで容量を使い切られないように）
create or replace function public.photo_count(uid uuid)
returns bigint language sql stable security definer set search_path = public, storage as $$
  select count(*) from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = uid::text;
$$;
drop policy if exists "photos insert own folder" on storage.objects;
create policy "photos insert own folder" on storage.objects for insert to authenticated with check (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_active(auth.uid())
  and public.photo_count(auth.uid()) < 1000
);

-- ---------- 毎朝のリマインド（migration 010。定期実行の登録は 010 のファイル末尾を参照） ----------
create table if not exists public.reminder_settings (
  user_id     uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  enabled     boolean not null default true,
  remind_at   text not null default '08:00' check (remind_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  last_sent   date,
  updated_at  timestamptz not null default now()
);

-- 本人が変えられるのは「オン/オフ」と時刻だけ（送信済みの記録は送信用の関数だけが書く）
create or replace function public.reminder_settings_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
    new.last_sent := case when tg_op = 'UPDATE' then old.last_sent else null end;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists reminder_settings_before_write on public.reminder_settings;
create trigger reminder_settings_before_write before insert or update on public.reminder_settings
  for each row execute function public.reminder_settings_before_write();

alter table public.reminder_settings enable row level security;
drop policy if exists "reminder own" on public.reminder_settings;
create policy "reminder own" on public.reminder_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 今送るべき人：スマホ通知をオンにしていて、設定時刻を過ぎて60分以内、今日まだ送っておらず、今朝の記録もまだの人
create or replace function public.reminder_due()
returns table (user_id uuid, nickname text) language sql stable security definer set search_path = public as $$
  with now_jst as (select (now() at time zone 'Asia/Tokyo') as ts)
  select p.id, p.nickname
  from public.profiles p
  left join public.reminder_settings r on r.user_id = p.id
  cross join now_jst n
  where p.status = 'active'
    and coalesce(r.enabled, true)
    and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
    and n.ts::date + coalesce(r.remind_at, '08:00')::time <= n.ts
    and n.ts::date + coalesce(r.remind_at, '08:00')::time > n.ts - interval '60 minutes'
    and coalesce(r.last_sent, date '1900-01-01') < n.ts::date
    and not exists (select 1 from public.posts x where x.author = p.id and x.date = n.ts::date);
$$;
revoke all on function public.reminder_due() from public, anon, authenticated;
grant execute on function public.reminder_due() to service_role;

-- 定期実行から送信用の関数を呼ぶときの合言葉（データベースの中だけで使う。だれも読めない）
alter table public.push_config add column if not exists cron_secret text not null
  default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

-- ---------- ゲスト（migration 011） ----------
-- ゲストかどうか
create or replace function public.is_guest(uid uuid)
returns boolean language sql stable security definer set search_path = public, auth as $$
  select coalesce((select u.is_anonymous from auth.users u where u.id = uid), false);
$$;

-- メンバー（＝承認済みで、ゲストではない人）
create or replace function public.is_active(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = uid and status = 'active')
     and not public.is_guest(uid);
$$;

-- ゲストが最初の利用者でも管理者にはならない
create or replace function public.profiles_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := auth.uid();
  if not exists (select 1 from public.profiles where role = 'admin') and not public.is_guest(auth.uid()) then
    new.role := 'admin';
    new.status := 'active';
  else
    new.role := 'member';
    new.status := case when (select approval from public.app_config where id = 1) = 'manual'
                       then 'pending' else 'active' end;
  end if;
  new.created_at := now();
  new.agreed_at := now();
  new.updated_at := now();
  return new;
end $$;

-- プロフィール：メンバーにはゲストのプロフィールは見えない。ゲストはメンバーのプロフィール（名前と色）が見える
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_admin(auth.uid())
  or ((public.is_active(auth.uid()) or public.is_guest(auth.uid())) and status = 'active' and not public.is_guest(id))
);

-- 記録：ゲストは自分の記録をつけられ、みんなの公開記録を読める（ゲストの記録はほかの人には見えない）
drop policy if exists "posts read" on public.posts;
create policy "posts read" on public.posts for select to authenticated using (
  author = auth.uid()
  or ((public.is_active(auth.uid()) or public.is_guest(auth.uid())) and public.post_is_shared(posts))
  or public.is_admin(auth.uid())
);
drop policy if exists "posts insert own" on public.posts;
create policy "posts insert own" on public.posts for insert to authenticated
  with check (public.is_active(auth.uid()) or public.is_guest(auth.uid()));
drop policy if exists "posts update own" on public.posts;
create policy "posts update own" on public.posts for update to authenticated
  using (author = auth.uid() and (public.is_active(auth.uid()) or public.is_guest(auth.uid())))
  with check (author = auth.uid());

-- 写真：ゲストは自分のフォルダに20枚まで。メンバーは1000枚まで
drop policy if exists "photos insert own folder" on storage.objects;
create policy "photos insert own folder" on storage.objects for insert to authenticated with check (
  bucket_id = 'photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and (
    (public.is_active(auth.uid()) and public.photo_count(auth.uid()) < 1000)
    or (public.is_guest(auth.uid()) and public.photo_count(auth.uid()) < 20)
  )
);

-- 毎朝の通知はメンバーだけ
create or replace function public.reminder_due()
returns table (user_id uuid, nickname text) language sql stable security definer set search_path = public as $$
  with now_jst as (select (now() at time zone 'Asia/Tokyo') as ts)
  select p.id, p.nickname
  from public.profiles p
  left join public.reminder_settings r on r.user_id = p.id
  cross join now_jst n
  where public.is_active(p.id)
    and coalesce(r.enabled, true)
    and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
    and n.ts::date + coalesce(r.remind_at, '08:00')::time <= n.ts
    and n.ts::date + coalesce(r.remind_at, '08:00')::time > n.ts - interval '60 minutes'
    and coalesce(r.last_sent, date '1900-01-01') < n.ts::date
    and not exists (select 1 from public.posts x where x.author = p.id and x.date = n.ts::date);
$$;
revoke all on function public.reminder_due() from public, anon, authenticated;
grant execute on function public.reminder_due() to service_role;

-- 管理画面用：ゲストの一覧（管理者だけ）
create or replace function public.admin_guest_ids()
returns setof uuid language sql stable security definer set search_path = public, auth as $$
  select u.id from auth.users u where u.is_anonymous and public.is_admin(auth.uid());
$$;
revoke all on function public.admin_guest_ids() from public, anon;
grant execute on function public.admin_guest_ids() to authenticated;
