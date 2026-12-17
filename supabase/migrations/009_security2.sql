-- 2026-12-18 セキュリティ見直し（2回目）
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください（何度実行しても大丈夫です）。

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
