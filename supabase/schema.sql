-- Run once in Supabase -> SQL editor. One shared workspace row; the server-side service key bypasses RLS,
-- and RLS stays ON with no policies so the anon key can never read or write it.
create table if not exists public.sponsoros_state (
  id         text primary key,
  state      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.sponsoros_state enable row level security;
