-- 0006 Circles: groups, membership, shared expenses, splits, settlements.
-- Personal tables never reference circles; sharing is always an explicit shared_expenses row.
create schema if not exists private;
grant usage on schema private to authenticated;

create table public.circles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create index circles_owner_idx on public.circles (owner_id);

create table public.circle_members (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (circle_id, user_id)
);
create index circle_members_user_idx on public.circle_members (user_id);

-- SECURITY DEFINER helpers avoid recursive RLS when policies need to look at circle_members.
create or replace function private.is_circle_member(p_circle uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.circle_members m where m.circle_id = p_circle and m.user_id = (select auth.uid()));
$$;
create or replace function private.is_circle_owner(p_circle uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.circles c where c.id = p_circle and c.owner_id = (select auth.uid()));
$$;
revoke all on function private.is_circle_member(uuid), private.is_circle_owner(uuid) from public, anon;
grant execute on function private.is_circle_member(uuid), private.is_circle_owner(uuid) to authenticated;

create or replace function public.add_owner_as_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.circle_members (circle_id, user_id, role) values (new.id, new.owner_id, 'owner');
  return new;
end $$;
revoke all on function public.add_owner_as_member() from public, anon, authenticated;
create trigger circles_add_owner after insert on public.circles for each row execute function public.add_owner_as_member();

create table public.circle_invitations (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  invited_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invitee_email text not null check (invitee_email = lower(invitee_email)),
  token_hash text not null unique, -- sha256 of the invite token; plaintext is shown once, never stored
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);
create index circle_invitations_circle_idx on public.circle_invitations (circle_id);
create index circle_invitations_invited_by_idx on public.circle_invitations (invited_by);

create table public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  paid_by uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  description text not null check (length(btrim(description)) between 1 and 120),
  expense_date date not null,
  split_method text not null check (split_method in ('equal', 'custom')),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, circle_id),
  foreign key (circle_id, paid_by) references public.circle_members (circle_id, user_id)
);
create index shared_expenses_circle_idx on public.shared_expenses (circle_id, expense_date desc);
create index shared_expenses_paid_by_idx on public.shared_expenses (paid_by);
create index shared_expenses_created_by_idx on public.shared_expenses (created_by);

create table public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  shared_expense_id uuid not null,
  circle_id uuid not null,
  user_id uuid not null,
  amount_paise bigint not null check (amount_paise >= 0),
  unique (shared_expense_id, user_id),
  foreign key (shared_expense_id, circle_id) references public.shared_expenses (id, circle_id) on delete cascade,
  foreign key (circle_id, user_id) references public.circle_members (circle_id, user_id)
);
create index expense_splits_circle_idx on public.expense_splits (circle_id);
create index expense_splits_user_idx on public.expense_splits (user_id);

-- Deferred check: splits must sum to the expense. Deferred so an expense and its splits can be written in one transaction.
create or replace function public.check_split_total()
returns trigger language plpgsql set search_path = '' as $$
declare exp_id uuid; total bigint; split_sum bigint;
begin
  if tg_table_name = 'shared_expenses' then exp_id := new.id; else exp_id := new.shared_expense_id; end if;
  select amount_paise into total from public.shared_expenses where id = exp_id;
  if total is null then return null; end if; -- expense deleted
  select coalesce(sum(amount_paise), 0) into split_sum from public.expense_splits where shared_expense_id = exp_id;
  if split_sum <> total then
    raise exception 'splits (%) do not sum to expense amount (%)', split_sum, total using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger shared_expenses_split_total after insert or update on public.shared_expenses
  deferrable initially deferred for each row execute function public.check_split_total();
create constraint trigger expense_splits_split_total after insert or update on public.expense_splits
  deferrable initially deferred for each row execute function public.check_split_total();

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  from_user uuid not null,
  to_user uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  settled_on date not null,
  note text,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  check (from_user <> to_user),
  foreign key (circle_id, from_user) references public.circle_members (circle_id, user_id),
  foreign key (circle_id, to_user) references public.circle_members (circle_id, user_id)
);
create index settlements_circle_idx on public.settlements (circle_id, settled_on desc);
create index settlements_from_idx on public.settlements (from_user);
create index settlements_to_idx on public.settlements (to_user);
create index settlements_created_by_idx on public.settlements (created_by);

-- Atomic create: expense + splits in one transaction (SECURITY INVOKER, so RLS still applies).
create or replace function public.create_shared_expense(
  p_circle uuid, p_paid_by uuid, p_amount bigint, p_description text, p_date date, p_method text, p_splits jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.shared_expenses (circle_id, paid_by, amount_paise, description, expense_date, split_method)
  values (p_circle, p_paid_by, p_amount, p_description, p_date, p_method) returning id into new_id;
  insert into public.expense_splits (shared_expense_id, circle_id, user_id, amount_paise)
  select new_id, p_circle, (s ->> 'user_id')::uuid, (s ->> 'amount_paise')::bigint from jsonb_array_elements(p_splits) s;
  return new_id;
end $$;
revoke all on function public.create_shared_expense(uuid, uuid, bigint, text, date, text, jsonb) from public, anon;
grant execute on function public.create_shared_expense(uuid, uuid, bigint, text, date, text, jsonb) to authenticated;

-- Accepting an invite: verifies token hash, expiry and that the signed-in email matches the invitee.
create or replace function public.accept_circle_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare inv public.circle_invitations; me uuid := (select auth.uid()); my_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into inv from public.circle_invitations
  where token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') and status = 'pending' and expires_at > now() for update;
  if inv.id is null or inv.invitee_email <> my_email then
    raise exception 'invalid or expired invitation' using errcode = '42501';
  end if;
  insert into public.circle_members (circle_id, user_id) values (inv.circle_id, me) on conflict do nothing;
  update public.circle_invitations set status = 'accepted' where id = inv.id;
  return inv.circle_id;
end $$;
revoke all on function public.accept_circle_invitation(text) from public, anon;
grant execute on function public.accept_circle_invitation(text) to authenticated;

alter table public.circles enable row level security;
alter table public.circle_members enable row level security;
alter table public.circle_invitations enable row level security;
alter table public.shared_expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;

-- circles: owner sees own circle immediately (needed for INSERT ... RETURNING), members see theirs.
create policy circles_select on public.circles for select to authenticated
  using (owner_id = (select auth.uid()) or private.is_circle_member(id));
create policy circles_insert on public.circles for insert to authenticated with check (owner_id = (select auth.uid()));
create policy circles_update on public.circles for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy circles_delete on public.circles for delete to authenticated using (owner_id = (select auth.uid()));

-- circle_members: no client INSERT/UPDATE policy on purpose (rows come from the owner trigger and accept_circle_invitation).
create policy circle_members_select on public.circle_members for select to authenticated using (private.is_circle_member(circle_id));
create policy circle_members_delete on public.circle_members for delete to authenticated
  using ((user_id = (select auth.uid()) and role <> 'owner') or (private.is_circle_owner(circle_id) and role <> 'owner'));

create policy invitations_select on public.circle_invitations for select to authenticated
  using (private.is_circle_owner(circle_id) or invited_by = (select auth.uid()));
create policy invitations_insert on public.circle_invitations for insert to authenticated
  with check (invited_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy invitations_update on public.circle_invitations for update to authenticated
  using (private.is_circle_owner(circle_id)) with check (private.is_circle_owner(circle_id));
create policy invitations_delete on public.circle_invitations for delete to authenticated using (private.is_circle_owner(circle_id));

create policy shared_expenses_select on public.shared_expenses for select to authenticated using (private.is_circle_member(circle_id));
create policy shared_expenses_insert on public.shared_expenses for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy shared_expenses_update on public.shared_expenses for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()) and private.is_circle_member(circle_id));
create policy shared_expenses_delete on public.shared_expenses for delete to authenticated using (created_by = (select auth.uid()));

create policy expense_splits_select on public.expense_splits for select to authenticated using (private.is_circle_member(circle_id));
create policy expense_splits_insert on public.expense_splits for insert to authenticated
  with check (private.is_circle_member(circle_id) and exists (
    select 1 from public.shared_expenses e where e.id = shared_expense_id and e.created_by = (select auth.uid())));
create policy expense_splits_update on public.expense_splits for update to authenticated
  using (exists (select 1 from public.shared_expenses e where e.id = shared_expense_id and e.created_by = (select auth.uid())))
  with check (exists (select 1 from public.shared_expenses e where e.id = shared_expense_id and e.created_by = (select auth.uid())));
create policy expense_splits_delete on public.expense_splits for delete to authenticated
  using (exists (select 1 from public.shared_expenses e where e.id = shared_expense_id and e.created_by = (select auth.uid())));

-- Settlements are records of payments made outside the app. A member records one they are party to.
create policy settlements_select on public.settlements for select to authenticated using (private.is_circle_member(circle_id));
create policy settlements_insert on public.settlements for insert to authenticated
  with check (created_by = (select auth.uid()) and (from_user = (select auth.uid()) or to_user = (select auth.uid())));
create policy settlements_update on public.settlements for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()) and (from_user = (select auth.uid()) or to_user = (select auth.uid())));
create policy settlements_delete on public.settlements for delete to authenticated using (created_by = (select auth.uid()));
