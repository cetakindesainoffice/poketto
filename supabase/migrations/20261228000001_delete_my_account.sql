-- Self-service permanent account deletion without an Edge Function.
--
-- The caller can only ever delete their own auth.users row (auth.uid() is read
-- from the verified JWT); every domain row is removed by ON DELETE CASCADE
-- from auth.users. Safe to re-run: CREATE OR REPLACE keeps the same signature.
--
-- Apply this file in Supabase SQL Editor on projects that already ran
-- 20261228000000_init.sql.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null then
    raise exception 'Tidak terautentikasi.' using errcode = '42501';
  end if;

  delete from auth.users where id = caller_id;
end;
$$;

comment on function public.delete_my_account() is
  'Permanently deletes the authenticated caller''s account and all cascaded app data.';

revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
