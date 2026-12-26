-- 2026-12-27 追加：登録せずに試せる「ゲスト」（Supabase の匿名ログイン）
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください（何度実行しても大丈夫です）。
--
-- ゲストにできること：自分の記録をつける（写真は20枚まで）、みんなの公開記録を見る（写真は見えない）
-- ゲストにできないこと：自分の記録をほかの人に見せる、いいね、プロジェクト、お知らせ、毎朝の通知
-- Google かメールで登録すると、同じアカウントのまま「メンバー」になり、記録もそのまま引き継がれる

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

-- 60日以上使われていないゲストを毎日1回削除する（登録したゲストは対象外）
create or replace function public.delete_stale_guests()
returns void language sql security definer set search_path = public, auth as $$
  delete from auth.users u
  where u.is_anonymous
    and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '60 days'
    and not exists (select 1 from public.posts p where p.author = u.id and p.created_at > now() - interval '60 days');
$$;
revoke all on function public.delete_stale_guests() from public, anon, authenticated;
select cron.schedule('asalog-delete-stale-guests', '17 4 * * *', $job$ select public.delete_stale_guests(); $job$);
