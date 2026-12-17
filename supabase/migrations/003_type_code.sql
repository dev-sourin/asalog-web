-- 2026-12-17 追加：あさタイプ診断の結果をプロフィールに保存する列
-- すでに schema.sql を実行済みのプロジェクトでは、これだけを SQL Editor で実行してください。
alter table public.profiles add column if not exists type_code text not null default '';
alter table public.profiles drop constraint if exists profiles_type_code_check;
alter table public.profiles add constraint profiles_type_code_check check (type_code in ('', 'EFS', 'EFW', 'ELS', 'ELW', 'NFS', 'NFW', 'NLS', 'NLW'));
