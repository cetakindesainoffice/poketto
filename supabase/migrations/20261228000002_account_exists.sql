-- Tells the sign-in screen whether an email is already registered.
--
-- Supabase's password sign-in returns the same `invalid_credentials` error for
-- an unknown email and for a wrong password. This tiny helper lets the client
-- show "Anda belum memiliki akun..." + open the signup form for unknown emails
-- and "Kata sandi salah..." for wrong passwords.
--
-- auth.users is not readable by anon/authenticated, so the lookup runs as the
-- function owner (SECURITY DEFINER) and only returns a boolean.
-- Safe to re-run: CREATE OR REPLACE keeps the same signature.
--
-- Apply this file in Supabase SQL Editor on projects that already ran
-- 20261228000000_init.sql and 20261228000001_delete_my_account.sql.

create or replace function public.account_exists(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where email is not null
      and lower(email) = lower(btrim(p_email))
  );
$$;

comment on function public.account_exists(text) is
  'Returns true when an auth account exists for the given email (used by the Poketto sign-in screen).';

revoke all on function public.account_exists(text) from public;
grant execute on function public.account_exists(text) to anon, authenticated;
