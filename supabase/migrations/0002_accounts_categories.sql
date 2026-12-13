-- 0002 Accounts and categories.
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  type text not null check (type in ('bank', 'cash', 'wallet', 'credit_card', 'investment', 'other')),
  institution text,
  last4 text check (last4 ~ '^[0-9]{4}$'),
  opening_balance_paise bigint not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id) -- target for composite FKs that enforce same-owner references
);
create index accounts_user_idx on public.accounts (user_id);

-- user_id NULL = system category (read-only to clients).
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('expense', 'income')),
  created_at timestamptz not null default now()
);
create unique index categories_system_slug_uq on public.categories (slug) where user_id is null;
create unique index categories_user_slug_uq on public.categories (user_id, slug) where user_id is not null;
create index categories_user_idx on public.categories (user_id);

create table public.categorization_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  match_type text not null check (match_type in ('merchant_contains', 'merchant_equals')),
  pattern text not null check (length(btrim(pattern)) between 1 and 80),
  priority integer not null default 100,
  created_at timestamptz not null default now()
);
create index categorization_rules_user_idx on public.categorization_rules (user_id);
create index categorization_rules_category_idx on public.categorization_rules (category_id);

-- A row may only point at a system category or one of the SAME user's categories.
create or replace function public.assert_category_visible()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and (c.user_id is null or c.user_id = new.user_id)
  ) then
    raise exception 'category % is not available to this user', new.category_id using errcode = '23503';
  end if;
  return new;
end $$;

create trigger rules_category_check before insert or update on public.categorization_rules
for each row execute function public.assert_category_visible();
create trigger accounts_updated before update on public.accounts for each row execute function public.set_updated_at();

insert into public.categories (user_id, slug, name, kind) values
  (null, 'food', 'Food & Dining', 'expense'), (null, 'groceries', 'Groceries', 'expense'),
  (null, 'shopping', 'Shopping', 'expense'), (null, 'travel', 'Travel', 'expense'),
  (null, 'utilities', 'Utilities & Bills', 'expense'), (null, 'entertainment', 'Entertainment', 'expense'),
  (null, 'subscriptions', 'Subscriptions', 'expense'), (null, 'rent', 'Rent & Housing', 'expense'),
  (null, 'health', 'Health', 'expense'), (null, 'transfers', 'Person-to-person', 'expense'),
  (null, 'other', 'Other', 'expense'),
  (null, 'salary', 'Salary', 'income'), (null, 'other-income', 'Other income', 'income')
on conflict (slug) where user_id is null do nothing;

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.categorization_rules enable row level security;

do $$
declare t text;
begin
  foreach t in array array['accounts', 'categorization_rules'] loop
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end $$;

create policy categories_select on public.categories for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy categories_insert_own on public.categories for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy categories_update_own on public.categories for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy categories_delete_own on public.categories for delete to authenticated
  using (user_id = (select auth.uid()));
