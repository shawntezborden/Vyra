-- Vyra dashboard: the hourly Meta sync (adds to schema.sql).
--
-- supabase/functions/meta-sync pulls each client's Meta numbers into ad_daily and reach. A job in the
-- database calls it every hour. Only the sync's server-side key writes; clients can only read.

-- Which Meta ad account belongs to each client: the number after "act_" in Ads Manager
alter table public.clients add column meta_account_id text check (meta_account_id ~ '^[0-9]+$');

-- One row per sync: how many calls went to Meta, and what went wrong, if anything
create table public.sync_runs (
  id bigint generated always as identity primary key,
  source text not null default 'meta',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  calls integer not null default 0,
  failed_calls integer not null default 0,
  error_kind text,                          -- token, access, rate or other
  detail jsonb
);
create index on public.sync_runs (started_at);

-- Each client's last good sync, or the problem that makes it wait 6 hours before trying again
create table public.sync_state (
  client_id uuid not null references public.clients (id) on delete cascade,
  source text not null default 'meta',
  synced_at timestamptz,
  error text,
  error_at timestamptz,
  primary key (client_id, source)
);

-- No access rules on purpose: only the server-side key (which skips them) can read or write these two
alter table public.sync_runs enable row level security;
alter table public.sync_state enable row level security;
revoke all on public.sync_runs, public.sync_state from anon, authenticated;

-- The server-side key needs table access too. New Supabase projects don't grant it on their own.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

-- The key the hourly job sends to start the sync. It's made here and never leaves the database.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'meta_sync_key', 'Lets the hourly job start the Meta sync');

create function public.check_sync_key(k text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'meta_sync_key' and decrypted_secret = k);
$$;
revoke all on function public.check_sync_key(text) from public, anon, authenticated;
grant execute on function public.check_sync_key(text) to service_role;

-- Every hour at 17 past, call the sync
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
select cron.schedule('meta-sync-hourly', '17 * * * *', $job$
  select net.http_post(
    url := 'https://yjfoyalfrmyppuospnsf.supabase.co/functions/v1/meta-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-key', (select decrypted_secret from vault.decrypted_secrets where name = 'meta_sync_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

-- Useful checks:
--   Meta calls in the last 15 days (full access needs 500+, under 15% failed):
--     select sum(calls) as calls, sum(failed_calls) as failed from public.sync_runs where started_at > now() - interval '15 days';
--   Last few runs:   select started_at, ok, calls, failed_calls, error_kind, detail from public.sync_runs order by id desc limit 5;
--   Run it now:      select net.http_post(url := 'https://yjfoyalfrmyppuospnsf.supabase.co/functions/v1/meta-sync',
--                      headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key',
--                        (select decrypted_secret from vault.decrypted_secrets where name = 'meta_sync_key')),
--                      body := '{"force": true}'::jsonb, timeout_milliseconds := 150000);
--   Connect a client's ad account: update public.clients set meta_account_id = '1234567890' where name = 'Summit Roofing';
