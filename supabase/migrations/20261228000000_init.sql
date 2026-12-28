-- =============================================================================
-- Poketto — initial schema, RLS, LWW sync triggers, and account bootstrap
-- =============================================================================
-- Design decisions (see README "Keputusan Arsitektur"):
--   * Ledger `transactions` is the single source of truth. Saldo Utama is
--     derived: wallets.opening_balance_idr + SUM(income) - SUM(expense).
--   * Every synced row has two timestamps:
--       updated_at        client-authored logical clock (last-write-wins)
--       server_updated_at server clock, set by trigger, used as pull cursor
--   * Rows are never hard-deleted by clients (no DELETE RLS policies); deletes
--     are tombstones (`deleted_at`) so offline devices cannot resurrect data.
--   * Rows are created with client-generated UUIDs so retries are idempotent.
--   * Composite FKs (id, user_id) stop a user from referencing another user's
--     wallet/category even though RLS alone would allow the UUID.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  currency text not null default 'IDR' check (currency = 'IDR'),
  timezone text not null default 'Asia/Jakarta' check (char_length(timezone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);

create table public.wallets (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Saldo Utama' check (char_length(name) between 1 and 40),
  opening_balance_idr bigint not null default 0
    check (opening_balance_idr between -1000000000000000 and 1000000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  constraint wallets_id_user_unique unique (id, user_id)
);

-- MVP: exactly one wallet ("Saldo Utama") per user.
create unique index wallets_one_per_user_idx on public.wallets (user_id);

create table public.categories (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  type text not null check (type in ('income', 'expense')),
  icon text not null default 'tag' check (char_length(icon) between 1 and 40),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  constraint categories_id_user_unique unique (id, user_id)
);

-- Active category names must be unique per user and type (case-insensitive).
create unique index categories_unique_active_name_idx
  on public.categories (user_id, lower(name), type)
  where deleted_at is null;

create table public.transactions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  wallet_id uuid not null,
  category_id uuid not null,
  type text not null check (type in ('income', 'expense')),
  amount_idr bigint not null check (amount_idr > 0 and amount_idr <= 1000000000000),
  note text not null default '' check (char_length(note) <= 280),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  constraint transactions_wallet_fk
    foreign key (wallet_id, user_id) references public.wallets (id, user_id) on delete cascade,
  constraint transactions_category_fk
    foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade
);

create index transactions_user_occurred_idx
  on public.transactions (user_id, occurred_at desc);
create index transactions_user_category_idx
  on public.transactions (user_id, category_id);
create index transactions_user_server_updated_idx
  on public.transactions (user_id, server_updated_at);
create index categories_user_server_updated_idx
  on public.categories (user_id, server_updated_at);

-- -----------------------------------------------------------------------------
-- Trigger: last-write-wins + server clock
-- -----------------------------------------------------------------------------
-- BEFORE UPDATE trigger returning NULL silently skips the write. PostgREST
-- then returns an empty representation, which the client interprets as
-- "server has a newer or equal version" and resolves by fetching the row.

create or replace function public.sync_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id then
      raise exception 'Kolom id/user_id tidak boleh diubah' using errcode = '42501';
    end if;
    if new.updated_at <= old.updated_at then
      return null;
    end if;
  end if;

  new.server_updated_at := now();
  return new;
end;
$$;

create trigger wallets_sync_before_write
  before insert or update on public.wallets
  for each row execute function public.sync_before_write();

create trigger categories_sync_before_write
  before insert or update on public.categories
  for each row execute function public.sync_before_write();

create trigger transactions_sync_before_write
  before insert or update on public.transactions
  for each row execute function public.sync_before_write();

create or replace function public.sync_before_write_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then
      raise exception 'Kolom id tidak boleh diubah' using errcode = '42501';
    end if;
    if new.updated_at <= old.updated_at then
      return null;
    end if;
  end if;

  new.server_updated_at := now();
  return new;
end;
$$;

create trigger profiles_sync_before_write
  before insert or update on public.profiles
  for each row execute function public.sync_before_write_profile();

-- -----------------------------------------------------------------------------
-- Trigger: domain guards
-- -----------------------------------------------------------------------------

-- System categories (saldo adjustment) are managed by the app and immutable.
create or replace function public.guard_system_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_system then
    if new.name is distinct from old.name
       or new.type is distinct from old.type
       or new.icon is distinct from old.icon
       or new.is_system is distinct from old.is_system
       or new.deleted_at is distinct from old.deleted_at then
      raise exception 'Kategori sistem tidak dapat diubah' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger categories_guard_system
  before update on public.categories
  for each row execute function public.guard_system_category();

-- A category type cannot change while transactions reference it.
create or replace function public.guard_category_type()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type is distinct from old.type and exists (
    select 1
    from public.transactions t
    where t.category_id = old.id and t.user_id = old.user_id
  ) then
    raise exception 'Tipe kategori tidak dapat diubah karena sudah dipakai transaksi'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger categories_guard_type
  before update on public.categories
  for each row execute function public.guard_category_type();

-- Transaction integrity:
--   * category type must match transaction type;
--   * new/re-assigned categories must be active;
--   * existing transactions may still be edited/deleted after their category
--     was soft-deleted (category unchanged) so history stays manageable.
create or replace function public.validate_transaction_row()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_category_type text;
  v_category_deleted timestamptz;
  v_wallet_deleted timestamptz;
  v_category_changed boolean;
  v_wallet_changed boolean;
  v_type_changed boolean;
begin
  select c.type, c.deleted_at
    into v_category_type, v_category_deleted
    from public.categories c
   where c.id = new.category_id and c.user_id = new.user_id;
  if not found then
    raise exception 'Kategori tidak ditemukan' using errcode = '23503';
  end if;

  select w.deleted_at
    into v_wallet_deleted
    from public.wallets w
   where w.id = new.wallet_id and w.user_id = new.user_id;
  if not found then
    raise exception 'Dompet tidak ditemukan' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    v_category_changed := true;
    v_wallet_changed := true;
    v_type_changed := true;
  else
    v_category_changed := new.category_id is distinct from old.category_id;
    v_wallet_changed := new.wallet_id is distinct from old.wallet_id;
    v_type_changed := new.type is distinct from old.type;
  end if;

  if v_category_changed and new.deleted_at is null and v_category_deleted is not null then
    raise exception 'Kategori sudah dihapus' using errcode = '23514';
  end if;

  if v_wallet_changed and new.deleted_at is null and v_wallet_deleted is not null then
    raise exception 'Dompet sudah dihapus' using errcode = '23514';
  end if;

  if (v_category_changed or v_type_changed) and new.deleted_at is null
     and v_category_type <> new.type then
    raise exception 'Tipe transaksi tidak sesuai dengan tipe kategori' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger transactions_validate_row
  before insert or update on public.transactions
  for each row execute function public.validate_transaction_row();

-- -----------------------------------------------------------------------------
-- Trigger: bootstrap profile, wallet and default categories on sign-up
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_tz text;
begin
  v_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Pengguna'
    ),
    60
  );
  v_tz := left(
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'timezone'), ''), 'Asia/Jakarta'),
    64
  );

  insert into public.profiles (id, display_name, timezone, created_at, updated_at)
  values (new.id, v_name, v_tz, now(), now());

  insert into public.wallets (id, user_id, name, opening_balance_idr, created_at, updated_at)
  values (gen_random_uuid(), new.id, 'Saldo Utama', 0, now(), now());

  insert into public.categories (id, user_id, name, type, icon, is_system, created_at, updated_at)
  values
    (gen_random_uuid(), new.id, 'Makan & Minum', 'expense', 'utensils', false, now(), now()),
    (gen_random_uuid(), new.id, 'Transportasi', 'expense', 'bus', false, now(), now()),
    (gen_random_uuid(), new.id, 'Tagihan', 'expense', 'receipt', false, now(), now()),
    (gen_random_uuid(), new.id, 'Belanja', 'expense', 'shopping-bag', false, now(), now()),
    (gen_random_uuid(), new.id, 'Hiburan', 'expense', 'film', false, now(), now()),
    (gen_random_uuid(), new.id, 'Kesehatan', 'expense', 'heart-pulse', false, now(), now()),
    (gen_random_uuid(), new.id, 'Pendidikan', 'expense', 'graduation-cap', false, now(), now()),
    (gen_random_uuid(), new.id, 'Rumah', 'expense', 'house', false, now(), now()),
    (gen_random_uuid(), new.id, 'Lainnya', 'expense', 'more-horizontal', false, now(), now()),
    (gen_random_uuid(), new.id, 'Gaji', 'income', 'banknote', false, now(), now()),
    (gen_random_uuid(), new.id, 'Bonus', 'income', 'gift', false, now(), now()),
    (gen_random_uuid(), new.id, 'Usaha', 'income', 'store', false, now(), now()),
    (gen_random_uuid(), new.id, 'Investasi', 'income', 'trending-up', false, now(), now()),
    (gen_random_uuid(), new.id, 'Pemasukan Lainnya', 'income', 'piggy-bank', false, now(), now()),
    (gen_random_uuid(), new.id, 'Penyesuaian Saldo Masuk', 'income', 'scale', true, now(), now()),
    (gen_random_uuid(), new.id, 'Penyesuaian Saldo Keluar', 'expense', 'scale', true, now(), now());

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
-- Deliberately no DELETE policies: clients soft-delete via `deleted_at`.
-- Hard deletes only happen through cascades from auth.users (account deletion).

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy wallets_select_own on public.wallets
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy wallets_insert_own on public.wallets
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy wallets_update_own on public.wallets
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy categories_select_own on public.categories
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy categories_insert_own on public.categories
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy categories_update_own on public.categories
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy transactions_select_own on public.transactions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy transactions_insert_own on public.transactions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy transactions_update_own on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- Privileges & function hardening
-- -----------------------------------------------------------------------------

revoke all on public.profiles, public.wallets, public.categories, public.transactions from anon;
revoke all on public.profiles, public.wallets, public.categories, public.transactions from public;
grant select, insert, update on public.profiles, public.wallets, public.categories, public.transactions to authenticated;
grant all on public.profiles, public.wallets, public.categories, public.transactions to service_role;

revoke all on function public.sync_before_write() from public, anon, authenticated;
revoke all on function public.sync_before_write_profile() from public, anon, authenticated;
revoke all on function public.guard_system_category() from public, anon, authenticated;
revoke all on function public.guard_category_type() from public, anon, authenticated;
revoke all on function public.validate_transaction_row() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.sync_before_write() to service_role;
grant execute on function public.sync_before_write_profile() to service_role;
grant execute on function public.guard_system_category() to service_role;
grant execute on function public.guard_category_type() to service_role;
grant execute on function public.validate_transaction_row() to service_role;
grant execute on function public.handle_new_user() to service_role;
