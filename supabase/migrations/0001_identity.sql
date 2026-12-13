-- 0001 Identity: profiles, user_preferences, shared helpers.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR' check (currency = 'INR'),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  monthly_income_paise bigint check (monthly_income_paise >= 0),
  period_start_day smallint not null default 1 check (period_start_day between 1 and 28),
  fixed_expenses_paise bigint not null default 0 check (fixed_expenses_paise >= 0),
  savings_paise bigint not null default 0 check (savings_paise >= 0),
  other_commitments_paise bigint not null default 0 check (other_commitments_paise >= 0),
  carry_forward_mode text not null default 'none' check (carry_forward_mode in ('none', 'surplus', 'all')),
  alert_thresholds smallint[] not null default '{50,75,90,100}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create trigger user_preferences_updated before update on public.user_preferences for each row execute function public.set_updated_at();

-- Create profile + preferences automatically on signup (runs as table owner; search_path pinned).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)));
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;

-- profiles: rows are created by the trigger; deleted only via auth.users cascade (account deletion workflow).
create policy profiles_select_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy prefs_select_own on public.user_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy prefs_insert_own on public.user_preferences for insert to authenticated with check (user_id = (select auth.uid()));
create policy prefs_update_own on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
