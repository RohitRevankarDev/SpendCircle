-- 0008 Onboarding plan and authenticated app API support.
-- Existing numbered migrations are kept immutable; this extends their schema safely.

alter table public.profiles
  add column monthly_income_paise bigint check (monthly_income_paise >= 0),
  add column fixed_expenses_paise bigint not null default 0 check (fixed_expenses_paise >= 0),
  add column savings_allocation_paise bigint not null default 0 check (savings_allocation_paise >= 0),
  add column other_commitments_paise bigint not null default 0 check (other_commitments_paise >= 0);

-- Preserve any plan information recorded by earlier app versions.
update public.profiles p
set monthly_income_paise = pref.monthly_income_paise,
    fixed_expenses_paise = pref.fixed_expenses_paise,
    savings_allocation_paise = pref.savings_paise,
    other_commitments_paise = pref.other_commitments_paise
from public.user_preferences pref
where pref.user_id = p.id and pref.monthly_income_paise is not null;

update public.profiles p
set onboarding_completed_at = coalesce(p.onboarding_completed_at, now())
from public.user_preferences pref
where pref.user_id = p.id and pref.monthly_income_paise is not null
  and exists (select 1 from public.accounts a where a.user_id = p.id)
  and p.onboarding_completed_at is null;

-- Keep the database-created profile useful for both email/password and OAuth signups.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    nullif(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), ''),
    nullif(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', ''), '')
  );
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Onboarding is one transaction so a profile cannot be marked complete without its account.
create or replace function public.complete_onboarding(
  p_monthly_income_paise bigint,
  p_fixed_expenses_paise bigint,
  p_savings_allocation_paise bigint,
  p_other_commitments_paise bigint,
  p_account_name text,
  p_account_type text,
  p_opening_balance_paise bigint
)
returns uuid language plpgsql set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  account_id uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_monthly_income_paise is null or p_fixed_expenses_paise is null or p_savings_allocation_paise is null
      or p_other_commitments_paise is null or p_opening_balance_paise is null
      or p_monthly_income_paise < 0 or p_fixed_expenses_paise < 0 or p_savings_allocation_paise < 0
      or p_other_commitments_paise < 0 or p_opening_balance_paise < 0 then
    raise exception 'paise amounts must not be negative' using errcode = '22023';
  end if;
  if length(btrim(p_account_name)) not between 1 and 80
      or p_account_type not in ('bank', 'cash', 'wallet', 'credit_card', 'investment', 'other') then
    raise exception 'invalid account details' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles p where p.id = me and p.onboarding_completed_at is not null) then
    raise exception 'onboarding is already complete' using errcode = '23505';
  end if;

  update public.profiles
  set monthly_income_paise = p_monthly_income_paise,
      fixed_expenses_paise = p_fixed_expenses_paise,
      savings_allocation_paise = p_savings_allocation_paise,
      other_commitments_paise = p_other_commitments_paise,
      onboarding_completed_at = now()
  where id = me;
  if not found then raise exception 'profile not found' using errcode = '23503'; end if;

  insert into public.accounts (user_id, name, type, opening_balance_paise)
  values (me, btrim(p_account_name), p_account_type, p_opening_balance_paise)
  returning id into account_id;
  return account_id;
end $$;
revoke all on function public.complete_onboarding(bigint, bigint, bigint, bigint, text, text, bigint) from public, anon;
grant execute on function public.complete_onboarding(bigint, bigint, bigint, bigint, text, text, bigint) to authenticated;

create or replace function public.create_budget_with_alerts(
  p_name text,
  p_period_type text,
  p_category_id uuid,
  p_limit_paise bigint,
  p_thresholds smallint[]
)
returns uuid language plpgsql set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  budget_id uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.budgets (user_id, name, period_type, category_id, limit_paise)
  values (me, btrim(p_name), p_period_type, p_category_id, p_limit_paise)
  returning id into budget_id;
  insert into public.budget_alerts (user_id, budget_id, threshold_percent)
  select me, budget_id, threshold from unnest(p_thresholds) as threshold
  on conflict (budget_id, threshold_percent) do nothing;
  return budget_id;
end $$;
revoke all on function public.create_budget_with_alerts(text, text, uuid, bigint, smallint[]) from public, anon;
grant execute on function public.create_budget_with_alerts(text, text, uuid, bigint, smallint[]) to authenticated;

-- Circle members can see names/avatars of people in that circle without exposing their plans.
create or replace function public.circle_member_profiles(p_circle_id uuid)
returns table(user_id uuid, display_name text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, p.avatar_url
  from public.circle_members m
  join public.profiles p on p.id = m.user_id
  where m.circle_id = p_circle_id and private.is_circle_member(p_circle_id)
  order by m.joined_at, m.user_id;
$$;
revoke all on function public.circle_member_profiles(uuid) from public, anon;
grant execute on function public.circle_member_profiles(uuid) to authenticated;

comment on column public.profiles.monthly_income_paise is 'Monthly income plan in integer paise.';
comment on column public.profiles.fixed_expenses_paise is 'Monthly fixed expense plan in integer paise.';
comment on column public.profiles.savings_allocation_paise is 'Monthly savings intention in integer paise.';
comment on column public.profiles.other_commitments_paise is 'Monthly other commitments in integer paise.';
