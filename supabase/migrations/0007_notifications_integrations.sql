-- 0007 Notifications, devices and ingestion credentials.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (length(kind) between 1 and 40),
  title text not null,
  body text,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  daily_briefing boolean not null default true,
  nightly_report boolean not null default true,
  budget_alerts boolean not null default true,
  spending_alerts boolean not null default true,
  circle_activity boolean not null default true,
  briefing_time time not null default '08:00',
  report_time time not null default '21:00',
  updated_at timestamptz not null default now()
);
create trigger notification_prefs_updated before update on public.notification_preferences for each row execute function public.set_updated_at();

create table public.connected_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  platform text not null check (platform in ('android', 'web', 'other')),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index connected_devices_user_idx on public.connected_devices (user_id);

-- Only a SHA-256 hash of the ingestion token is stored. The plaintext is generated server-side and shown once.
create table public.ingestion_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  device_id uuid,
  label text not null check (length(btrim(label)) between 1 and 60),
  token_prefix text not null check (length(token_prefix) = 8), -- display only, e.g. "scg_a1b2"
  token_hash text not null unique,
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (device_id, user_id) references public.connected_devices (id, user_id) on delete set null (device_id)
);
create index ingestion_keys_user_idx on public.ingestion_api_keys (user_id);
create index ingestion_keys_device_idx on public.ingestion_api_keys (device_id) where device_id is not null;

create table public.notification_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  api_key_id uuid,
  received_at timestamptz not null default now(),
  status text not null check (status in ('accepted', 'duplicate', 'rejected', 'unparsed')),
  reason text,
  observation_id uuid,
  foreign key (api_key_id, user_id) references public.ingestion_api_keys (id, user_id) on delete set null (api_key_id),
  foreign key (observation_id, user_id) references public.transaction_observations (id, user_id) on delete set null (observation_id)
);
create index notification_events_user_idx on public.notification_events (user_id, received_at desc);
create index notification_events_key_idx on public.notification_events (api_key_id) where api_key_id is not null;
create index notification_events_obs_idx on public.notification_events (observation_id) where observation_id is not null;

do $$
declare t text;
begin
  foreach t in array array['notifications', 'notification_preferences', 'connected_devices', 'ingestion_api_keys', 'notification_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
  -- notification_events are an append-only log: no UPDATE policy.
  foreach t in array array['notifications', 'notification_preferences', 'connected_devices', 'ingestion_api_keys'] loop
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
  end loop;
end $$;

-- Clients may only rename/revoke a key, never swap its hash, owner or expiry.
revoke update on public.ingestion_api_keys from authenticated;
grant update (label, revoked_at) on public.ingestion_api_keys to authenticated;
