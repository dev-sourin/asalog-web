-- 2026-12-18 セキュリティ修正
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください（何度実行しても大丈夫です）。

-- ① 他人の写真を自分の投稿に「紐づけて」見られるようにする抜け道をふさぐ
--    投稿に付けられる写真は、投稿者本人のフォルダの写真だけにする
update public.posts set photo_path = null
  where photo_path is not null and split_part(photo_path, '/', 1) <> author::text;
alter table public.posts drop constraint if exists posts_photo_owner;
alter table public.posts add constraint posts_photo_owner
  check (photo_path is null or split_part(photo_path, '/', 1) = author::text);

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

-- ② 入力の上限（大量データの書き込みを防ぐ）
alter table public.posts drop constraint if exists posts_tags_limit;
alter table public.posts add constraint posts_tags_limit check (cardinality(tags) <= 30 and cardinality(balance) <= 10);
alter table public.posts drop constraint if exists posts_short_fields;
alter table public.posts add constraint posts_short_fields check (
  char_length(maker) <= 20 and char_length(feel) <= 5 and char_length(place) <= 20 and char_length(with_whom) <= 20
  and char_length(dur) <= 10 and char_length(sat) <= 5 and char_length(mood) <= 20);
alter table public.surveys drop constraint if exists surveys_answers_size;
alter table public.surveys add constraint surveys_answers_size check (pg_column_size(answers) < 4096);
alter table public.favorites drop constraint if exists favorites_maker_len;
alter table public.favorites add constraint favorites_maker_len check (char_length(maker) <= 20);

-- ③ 投稿の日付は 2020年〜「明日」まで（タイムゾーン差を考えて1日の余裕）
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
