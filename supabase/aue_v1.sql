-- Auto Reach Engine (Vercel): penyimpanan status di Supabase.
-- Jalankan sekali di Supabase > SQL Editor > New query > Run. Aman dijalankan ulang.
create table if not exists public.aue_state (
  id          text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);
alter table public.aue_state enable row level security;
revoke all on public.aue_state from anon, authenticated;
grant all on public.aue_state to service_role;
notify pgrst, 'reload schema';
