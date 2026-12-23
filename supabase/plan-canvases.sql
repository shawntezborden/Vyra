-- Vyra plan canvases (vyracreate.com/plan): already applied to the Supabase project "Vyra".
-- Each canvas has one owner. The owner can share it with specific emails; those people sign in
-- with an emailed link and can only view the canvases shared with them.
-- Sharing goes through the plan-share Edge Function (supabase/functions/plan-share), because new
-- sign-ups are off and it has to give the email a login first.

-- Who may create canvases (Vyra staff), by sign-in email. Nobody reads this table from the page.
create table if not exists public.plan_staff (
  email text primary key check (email = lower(email))
);
alter table public.plan_staff enable row level security;
insert into public.plan_staff (email) values ('bordenshawntez@gmail.com'), ('shawntez@vyracreate.com')
  on conflict do nothing;

create table if not exists public.plan_boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default 'Untitled canvas',
  kind text not null default 'blank' check (kind in ('client', 'hire', 'blank')),
  data jsonb not null default '{}'::jsonb,
  view jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists plan_boards_owner_idx on public.plan_boards (owner_id);

create table if not exists public.plan_board_shares (
  board_id uuid not null references public.plan_boards (id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1),
  created_at timestamptz not null default now(),
  primary key (board_id, email)
);
create index if not exists plan_board_shares_email_idx on public.plan_board_shares (email);

alter table public.plan_boards enable row level security;
alter table public.plan_board_shares enable row level security;
grant select, insert, update, delete on public.plan_boards to authenticated;
grant select, insert, delete on public.plan_board_shares to authenticated;
revoke all on public.plan_boards, public.plan_board_shares, public.plan_staff from anon;

-- Helpers. plan_is_staff is called by the page; the private ones only by the access rules.
create or replace function public.plan_my_email() returns text
  language sql stable set search_path = '' as $$
  select lower(coalesce((select auth.jwt()) ->> 'email', ''))
$$;
create or replace function public.plan_is_staff() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_staff s where s.email = lower(coalesce((select auth.jwt()) ->> 'email', '')))
$$;
revoke execute on function public.plan_my_email(), public.plan_is_staff() from public, anon;
grant execute on function public.plan_my_email(), public.plan_is_staff() to authenticated;

create schema if not exists private;
grant usage on schema private to authenticated;
create or replace function private.plan_can_view(b uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_board_shares s
                 where s.board_id = b and s.email = lower(coalesce((select auth.jwt()) ->> 'email', '')))
$$;
create or replace function private.plan_owns(b uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_boards x where x.id = b and x.owner_id = (select auth.uid()))
$$;
revoke execute on function private.plan_can_view(uuid), private.plan_owns(uuid) from public, anon;
grant execute on function private.plan_can_view(uuid), private.plan_owns(uuid) to authenticated;

-- Canvases: the owner does everything; people it's shared with can only read it.
create policy "plan boards: owner or shared can read" on public.plan_boards
  for select to authenticated using (owner_id = (select auth.uid()) or private.plan_can_view(id));
create policy "plan boards: staff create their own" on public.plan_boards
  for insert to authenticated with check (owner_id = (select auth.uid()) and public.plan_is_staff());
create policy "plan boards: owner edits" on public.plan_boards
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "plan boards: owner deletes" on public.plan_boards
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Shares: the owner manages them; a person can see the shares made to their own email.
create policy "plan shares: owner or the person shared with can read" on public.plan_board_shares
  for select to authenticated using (private.plan_owns(board_id) or email = public.plan_my_email());
create policy "plan shares: owner adds" on public.plan_board_shares
  for insert to authenticated with check (private.plan_owns(board_id));
create policy "plan shares: owner removes" on public.plan_board_shares
  for delete to authenticated using (private.plan_owns(board_id));

create or replace function public.plan_touch() returns trigger
  language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists plan_boards_touch on public.plan_boards;
create trigger plan_boards_touch before update on public.plan_boards
  for each row execute function public.plan_touch();

-- ---------- Dec 23 2026: shares can be view only or can edit (migration plan_share_can_edit) ----------
alter table public.plan_board_shares add column if not exists can_edit boolean not null default false;
create or replace function private.plan_can_edit(b uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_board_shares s
                 where s.board_id = b and s.can_edit
                   and s.email = lower(coalesce((select auth.jwt()) ->> 'email', '')))
$$;
revoke execute on function private.plan_can_edit(uuid) from public, anon;
grant execute on function private.plan_can_edit(uuid) to authenticated;
-- The owner, or someone it's shared with as an editor, can change what's on a canvas. Only the owner deletes or shares.
drop policy if exists "plan boards: owner edits" on public.plan_boards;
create policy "plan boards: owner or editor edits" on public.plan_boards
  for update to authenticated
  using (owner_id = (select auth.uid()) or private.plan_can_edit(id))
  with check (owner_id = (select auth.uid()) or private.plan_can_edit(id));
-- Nobody can change who owns a canvas through the API.
revoke update on public.plan_boards from authenticated;
grant update (name, kind, data, view) on public.plan_boards to authenticated;
-- The owner can switch a share between view only and can edit.
create policy "plan shares: owner changes" on public.plan_board_shares
  for update to authenticated using (private.plan_owns(board_id)) with check (private.plan_owns(board_id));
grant update (board_id, email, can_edit) on public.plan_board_shares to authenticated;
revoke truncate, trigger, references on public.plan_boards, public.plan_board_shares from authenticated;
-- The page saves with a check on updated_at, so two editors never overwrite each other: if someone else
-- saved first, it pulls their version, merges card by card, and saves again.
