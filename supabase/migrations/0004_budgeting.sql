-- 0004 Budgeting.
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  period_type text not null check (period_type in ('weekly', 'monthly')),
  category_id uuid references public.categories (id) on delete set null, -- NULL = overall budget
  limit_paise bigint not null check (limit_paise > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index budgets_user_idx on public.budgets (user_id);
create index budgets_category_idx on public.budgets (category_id) where category_id is not null;
create unique index budgets_one_active_uq on public.budgets
  (user_id, period_type, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid)) where is_active;

-- Snapshot of each closed/open period for budget history.
create table public.budget_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  budget_id uuid not null,
  period_start date not null,
  period_end date not null,
  limit_paise bigint not null check (limit_paise > 0),
  spent_paise bigint,
  closed_at timestamptz,
  check (period_end >= period_start),
  unique (budget_id, period_start),
  foreign key (budget_id, user_id) references public.budgets (id, user_id) on delete cascade
);
create index budget_periods_user_idx on public.budget_periods (user_id);

create table public.budget_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  budget_id uuid not null,
  threshold_percent smallint not null check (threshold_percent in (50, 75, 90, 100)),
  is_enabled boolean not null default true,
  unique (budget_id, threshold_percent),
  foreign key (budget_id, user_id) references public.budgets (id, user_id) on delete cascade
);
create index budget_alerts_user_idx on public.budget_alerts (user_id);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  target_paise bigint not null check (target_paise > 0),
  saved_paise bigint not null default 0 check (saved_paise >= 0),
  target_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index savings_goals_user_idx on public.savings_goals (user_id);

create trigger budgets_category_check before insert or update on public.budgets
for each row execute function public.assert_category_visible();
create trigger budgets_updated before update on public.budgets for each row execute function public.set_updated_at();
create trigger savings_goals_updated before update on public.savings_goals for each row execute function public.set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['budgets', 'budget_periods', 'budget_alerts', 'savings_goals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end $$;
