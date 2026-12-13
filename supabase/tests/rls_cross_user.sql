-- Cross-user RLS test (NOT YET EXECUTED). Run against a LOCAL Supabase db only: `supabase test db`.
-- Requires pgTAP. Creates two users, then verifies user B can neither see nor modify user A's rows.
begin;
select plan(6);

insert into auth.users (id, email, instance_id, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@test.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@test.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
insert into public.accounts (id, name, type) values ('11111111-1111-1111-1111-111111111111', 'A bank', 'bank');
insert into public.transactions (type, amount_paise, account_id, occurred_on) values ('expense', 5000, '11111111-1111-1111-1111-111111111111', current_date);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is((select count(*)::int from public.accounts), 0, 'B cannot read A accounts');
select is((select count(*)::int from public.transactions), 0, 'B cannot read A transactions');
select throws_ok(
  $$insert into public.transactions (type, amount_paise, account_id, occurred_on) values ('expense', 1, '11111111-1111-1111-1111-111111111111', current_date)$$,
  '23503', null, 'B cannot attach a transaction to A account (composite FK)');
select throws_ok(
  $$insert into public.accounts (user_id, name, type) values ('00000000-0000-0000-0000-0000000000a1', 'spoof', 'bank')$$,
  '42501', null, 'B cannot insert rows owned by A');
update public.accounts set name = 'hacked' where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.accounts), 0, 'B update of A account affects nothing');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
delete from public.transactions; -- no DELETE policy: RLS silently deletes nothing (no error is raised)
select is((select count(*)::int from public.transactions), 1, 'transactions cannot be hard-deleted by their owner');

select * from finish();
rollback;
