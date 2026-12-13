-- 0005 Recurring transactions and subscriptions.
create table public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount_paise bigint not null check (amount_paise > 0),
  merchant text,
  category_id uuid references public.categories (id) on delete set null,
  account_id uuid,
  cadence text not null check (cadence in ('weekly', 'monthly', 'quarterly', 'yearly')),
  next_due_on date,
  last_seen_on date,
  is_commitment boolean not null default true,
  detected_by text not null default 'user' check (detected_by in ('user', 'auto')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete set null (account_id)
);
create index recurring_user_idx on public.recurring_transactions (user_id);
create index recurring_account_idx on public.recurring_transactions (account_id) where account_id is not null;
create index recurring_category_idx on public.recurring_transactions (category_id) where category_id is not null;

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  amount_paise bigint not null check (amount_paise > 0),
  billing_cycle text not null check (billing_cycle in ('weekly', 'monthly', 'quarterly', 'yearly')),
  next_renewal_on date,
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  category_id uuid references public.categories (id) on delete set null,
  recurring_transaction_id uuid,
  cancelled_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (recurring_transaction_id, user_id) references public.recurring_transactions (id, user_id) on delete set null (recurring_transaction_id)
);
create index subscriptions_user_idx on public.subscriptions (user_id);
create index subscriptions_category_idx on public.subscriptions (category_id) where category_id is not null;
create index subscriptions_recurring_idx on public.subscriptions (recurring_transaction_id) where recurring_transaction_id is not null;

create trigger recurring_category_check before insert or update on public.recurring_transactions
for each row execute function public.assert_category_visible();
create trigger subscriptions_category_check before insert or update on public.subscriptions
for each row execute function public.assert_category_visible();
create trigger recurring_updated before update on public.recurring_transactions for each row execute function public.set_updated_at();
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['recurring_transactions', 'subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end $$;
