-- 2026-12-18 追加：毎朝のリマインド通知（各自が時刻を設定。未設定なら8:00）
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください（何度実行しても大丈夫です）。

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

-- 5分ごとに送信用の関数を呼ぶ（Supabase の pg_cron と pg_net を使う）
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
select cron.schedule(
  'asalog-daily-reminder',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url := 'https://zjleubwehpjocdeomdcy.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select cron_secret from public.push_config where id = 1)),
    body := '{"mode":"daily"}'::jsonb,
    timeout_milliseconds := 20000
  )
  where exists (select 1 from public.push_config where id = 1);
  $job$
);
