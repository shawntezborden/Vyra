-- Vyra client dashboard: tables and access rules for Supabase.
--
-- Clients log in with their email and can only READ their own rows. Nothing on the page can write:
-- the hourly pull from Meta and GoHighLevel writes with the server-only key, which skips these rules.

-- One row per client business
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  trade text,
  start_date date not null,                 -- first day with Vyra
  retainer numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

-- Which logins can see which client: the client's own people, plus Vyra staff
create table public.client_users (
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  primary key (user_id, client_id)
);

-- Meta ads, one row per day (pulled every hour)
create table public.ad_daily (
  client_id uuid not null references public.clients (id) on delete cascade,
  date date not null,
  spend numeric(12, 2) not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,        -- link clicks
  leads integer not null default 0,
  primary key (client_id, date)
);

-- People reached. It can't be added up across days, so Meta's own number is stored per month and for all time.
create table public.reach (
  client_id uuid not null references public.clients (id) on delete cascade,
  period text not null check (period = 'lifetime' or period ~ '^\d{4}-\d{2}$'),  -- 'YYYY-MM' or 'lifetime'
  people integer not null default 0,
  primary key (client_id, period)
);

-- What the client paid Vyra
create table public.retainer_payments (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  date date not null,
  amount numeric(12, 2) not null
);

-- From GoHighLevel: appointments booked from ad leads
create table public.appointments (
  id text primary key,                      -- GoHighLevel appointment id
  client_id uuid not null references public.clients (id) on delete cascade,
  date date not null
);

-- From GoHighLevel: deals marked won, with the job amount
create table public.jobs (
  id text primary key,                      -- GoHighLevel opportunity id
  client_id uuid not null references public.clients (id) on delete cascade,
  customer text not null,                   -- GoHighLevel contact id, so repeat jobs add up per customer
  amount numeric(12, 2) not null,
  date date not null                        -- the day it was marked won
);

create index on public.client_users (client_id);
create index on public.retainer_payments (client_id, date);
create index on public.appointments (client_id, date);
create index on public.jobs (client_id, date);

-- Access rules: a logged-in person reads only the clients they're linked to
alter table public.clients enable row level security;
alter table public.client_users enable row level security;
alter table public.ad_daily enable row level security;
alter table public.reach enable row level security;
alter table public.retainer_payments enable row level security;
alter table public.appointments enable row level security;
alter table public.jobs enable row level security;

create policy "See own links" on public.client_users
  for select to authenticated using (user_id = (select auth.uid()));

create policy "See own client" on public.clients
  for select to authenticated using (id in (select client_id from public.client_users where user_id = (select auth.uid())));

create policy "See own ad numbers" on public.ad_daily
  for select to authenticated using (client_id in (select client_id from public.client_users where user_id = (select auth.uid())));

create policy "See own reach" on public.reach
  for select to authenticated using (client_id in (select client_id from public.client_users where user_id = (select auth.uid())));

create policy "See own retainer payments" on public.retainer_payments
  for select to authenticated using (client_id in (select client_id from public.client_users where user_id = (select auth.uid())));

create policy "See own appointments" on public.appointments
  for select to authenticated using (client_id in (select client_id from public.client_users where user_id = (select auth.uid())));

create policy "See own jobs" on public.jobs
  for select to authenticated using (client_id in (select client_id from public.client_users where user_id = (select auth.uid())));

-- Logged-in people may read these tables (the policies above limit them to their own client's rows).
-- New Supabase projects don't grant this on their own. Logged-out visitors get nothing.
grant usage on schema public to authenticated;
grant select on public.clients, public.client_users, public.ad_daily, public.reach,
  public.retainer_payments, public.appointments, public.jobs to authenticated;
revoke all on all tables in schema public from anon;

-- Adding a client:
--   1. insert into public.clients (name, trade, start_date, retainer, meta_account_id)
--        values ('Summit Roofing', 'Roofing', '2027-01-01', 2500, '1234567890') returning id;
--      meta_account_id is their ad account number, the digits after "act_" (see meta-sync.sql).
--   2. Authentication > Users > Add user > Create new user: their email, "Auto Confirm User" on, no password needed.
--      Not "Send invitation": that email isn't set up to open the dashboard.
--   3. insert into public.client_users (user_id, client_id)
--        select id, '<the client id from step 1>' from auth.users where email = 'owner@summitroofing.com';
--   Do step 3 with your own email too, so you can open every client's dashboard.
