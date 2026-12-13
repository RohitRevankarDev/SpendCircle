-- 0003 Ledger: canonical transactions, notification observations, observation<->transaction matches.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer', 'refund', 'adjustment')),
  amount_paise bigint not null check (amount_paise > 0),
  account_id uuid not null,               -- source account for transfers
  to_account_id uuid,                     -- transfers only
  direction text check (direction in ('in', 'out')), -- adjustments only
  verification text not null default 'confirmed' check (verification in ('provisional', 'confirmed')),
  source text not null default 'manual' check (source in ('manual', 'csv', 'notification_macrodroid', 'notification_android')),
  category_id uuid references public.categories (id) on delete set null,
  merchant text,
  note text,
  occurred_at timestamptz not null default now(),
  occurred_on date not null,              -- local calendar date in the user's timezone, set by the API
  refund_of_id uuid,
  is_commitment boolean not null default false,
  reversed_at timestamptz,                -- reversal instead of hard delete; reversed rows never affect balances
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- Composite FKs make cross-user references structurally impossible.
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete restrict,
  foreign key (to_account_id, user_id) references public.accounts (id, user_id) on delete restrict,
  foreign key (refund_of_id, user_id) references public.transactions (id, user_id) on delete restrict,
  constraint transfer_shape check ((type = 'transfer') = (to_account_id is not null)),
  constraint transfer_distinct check (to_account_id is null or to_account_id <> account_id),
  constraint transfer_unclassified check (type <> 'transfer' or category_id is null),
  constraint adjustment_direction check ((type = 'adjustment') = (direction is not null)),
  constraint refund_reference_only check (refund_of_id is null or type = 'refund')
);
create index transactions_user_date_idx on public.transactions (user_id, occurred_on desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_to_account_idx on public.transactions (to_account_id) where to_account_id is not null;
create index transactions_category_idx on public.transactions (category_id) where category_id is not null;
create index transactions_refund_of_idx on public.transactions (refund_of_id) where refund_of_id is not null;

create trigger transactions_category_check before insert or update on public.transactions
for each row execute function public.assert_category_visible();
create trigger transactions_updated before update on public.transactions for each row execute function public.set_updated_at();

-- Refund rules: original must be a live expense; cumulative refunds may not exceed it.
create or replace function public.enforce_refund_rules()
returns trigger language plpgsql set search_path = '' as $$
declare orig public.transactions; already bigint;
begin
  if new.type <> 'refund' or new.refund_of_id is null then return new; end if;
  select * into orig from public.transactions where id = new.refund_of_id and user_id = new.user_id for update;
  if orig.id is null or orig.type <> 'expense' or orig.reversed_at is not null then
    raise exception 'a refund must reference a live expense' using errcode = '23514';
  end if;
  select coalesce(sum(amount_paise), 0) into already from public.transactions
  where refund_of_id = new.refund_of_id and reversed_at is null and id is distinct from new.id;
  if new.reversed_at is null and already + new.amount_paise > orig.amount_paise then
    raise exception 'refunds exceed the original expense amount' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger transactions_refund_rules before insert or update on public.transactions
for each row execute function public.enforce_refund_rules();

-- Derived balances: each transaction counted once per account it touches. security_invoker => RLS applies.
create view public.account_balances with (security_invoker = true) as
select a.id as account_id, a.user_id,
  a.opening_balance_paise
    + coalesce(sum(x.impact) filter (where x.verification = 'confirmed'), 0) as confirmed_balance_paise,
  coalesce(sum(x.impact) filter (where x.verification = 'provisional'), 0) as provisional_delta_paise
from public.accounts a
left join lateral (
  select t.verification,
    case
      when t.type in ('income', 'refund') then t.amount_paise
      when t.type = 'expense' then -t.amount_paise
      when t.type = 'adjustment' then case t.direction when 'in' then t.amount_paise else -t.amount_paise end
      when t.type = 'transfer' and t.account_id = a.id then -t.amount_paise
      when t.type = 'transfer' and t.to_account_id = a.id then t.amount_paise
    end as impact
  from public.transactions t
  where t.reversed_at is null and (t.account_id = a.id or t.to_account_id = a.id)
) x on true
group by a.id, a.user_id, a.opening_balance_paise;

-- Observations: what a notification/CSV row told us. No raw message text is stored (privacy).
create table public.transaction_observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('notification_macrodroid', 'notification_android', 'csv')),
  direction text not null check (direction in ('debit', 'credit')),
  amount_paise bigint not null check (amount_paise > 0),
  merchant text,
  reference text,
  account_last4 text check (account_last4 ~ '^[0-9]{4}$'),
  account_id uuid,
  observed_at timestamptz not null,
  parse_confidence smallint not null default 0 check (parse_confidence between 0 and 100),
  fingerprint_hash text not null,         -- exact-replay protection only; never used to merge
  status text not null default 'pending' check (status in ('pending', 'linked', 'needs_review', 'dismissed')),
  transaction_id uuid,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, fingerprint_hash),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete set null (account_id),
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete set null (transaction_id)
);
create index observations_user_time_idx on public.transaction_observations (user_id, observed_at desc);
create index observations_account_idx on public.transaction_observations (account_id) where account_id is not null;
create index observations_transaction_idx on public.transaction_observations (transaction_id) where transaction_id is not null;

-- Candidate links with the evidence behind them. Several observations may point at one transaction.
create table public.transaction_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  observation_id uuid not null,
  transaction_id uuid not null,
  score smallint not null check (score >= 0),
  signals jsonb not null default '[]',
  decision text not null check (decision in ('auto_matched', 'needs_review', 'confirmed', 'rejected')),
  created_at timestamptz not null default now(),
  unique (observation_id, transaction_id),
  foreign key (observation_id, user_id) references public.transaction_observations (id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete cascade
);
create index matches_user_idx on public.transaction_matches (user_id);
create index matches_transaction_idx on public.transaction_matches (transaction_id);

alter table public.transactions enable row level security;
alter table public.transaction_observations enable row level security;
alter table public.transaction_matches enable row level security;

do $$
declare t text;
begin
  -- transactions and matches: no DELETE policy (reverse instead). Observations may be deleted by their owner.
  foreach t in array array['transactions', 'transaction_observations', 'transaction_matches'] loop
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
  end loop;
end $$;
create policy transaction_observations_delete_own on public.transaction_observations for delete to authenticated
  using (user_id = (select auth.uid()));
