-- VibeRooms Supabase verification (read-only)
--
-- How to use:
--   1. Open Supabase Dashboard -> SQL Editor -> New query.
--   2. Paste this entire file and click Run.
--   3. Every row should show status = 'PASS'.
--
-- This checks the database schema/RLS/policies/grants created by:
--   supabase/migrations/0001_init.sql
--   supabase/migrations/0002_room_snapshots.sql
--   supabase/migrations/0003_room_snapshots_grants.sql
--   supabase/migrations/0004_search_grants.sql
--   supabase/migrations/0005_feedback.sql
--   supabase/migrations/0006_feedback_feed.sql
--
-- It cannot check your API keys. For keys/connectivity, start the server and
-- look for: [server] supabase configured: yes
--           [server] restored N room(s) from Supabase

with expected_tables(table_name) as (
  values
    ('artist_tags'),
    ('favorites'),
    ('feedback'),
    ('follows'),
    ('messages'),
    ('plays'),
    ('profiles'),
    ('queue_items'),
    ('quota_log'),
    ('reports'),
    ('room_members'),
    ('room_snapshots'),
    ('rooms'),
    ('search_cache'),
    ('song_sources'),
    ('songs'),
    ('user_taste'),
    ('votes')
),
expected_policies(table_name, policy_name) as (
  values
    ('profiles', 'profiles are readable by everyone'),
    ('profiles', 'users insert own profile'),
    ('profiles', 'users update own profile'),
    ('rooms', 'public rooms are readable by everyone'),
    ('songs', 'songs are readable by everyone'),
    ('song_sources', 'song_sources are readable by everyone'),
    ('messages', 'messages are readable by everyone'),
    ('favorites', 'favorites readable by owner'),
    ('favorites', 'favorites managed by owner'),
    ('feedback', 'anyone can submit feedback'),
    ('user_taste', 'user_taste readable by owner'),
    ('user_taste', 'user_taste managed by owner')
),
expected_columns(column_name, data_type) as (
  values
    ('id', 'text'),
    ('state', 'jsonb'),
    ('updated_at', 'timestamp with time zone')
),
tables_check as (
  select
    'All 18 expected tables exist'::text as check_name,
    (count(*) filter (where t.table_name is not null) = 18) as passed,
    (
      (count(*) filter (where t.table_name is not null))::text || '/18 present' ||
      coalesce(
        '; missing: ' || string_agg(e.table_name, ', ' order by e.table_name)
          filter (where t.table_name is null),
        ''
      )
    ) as details
  from expected_tables e
  left join information_schema.tables t
    on t.table_schema = 'public'
   and t.table_name = e.table_name
   and t.table_type = 'BASE TABLE'
),
rls_check as (
  select
    'Row Level Security enabled on every expected table'::text as check_name,
    bool_and(coalesce(c.relrowsecurity, false)) as passed,
    (
      (count(*) filter (where c.relrowsecurity))::text || '/18 with RLS enabled' ||
      coalesce(
        '; missing or disabled: ' ||
          string_agg(e.table_name, ', ' order by e.table_name)
            filter (where not coalesce(c.relrowsecurity, false)),
        ''
      )
    ) as details
  from expected_tables e
  left join pg_namespace n
    on n.nspname = 'public'
  left join pg_class c
    on c.relnamespace = n.oid
   and c.relname = e.table_name
   and c.relkind in ('r', 'p')
),
policies_check as (
  select
    'All 12 migration policies exist'::text as check_name,
    (count(*) filter (where p.policyname is not null) = 12) as passed,
    (
      (count(*) filter (where p.policyname is not null))::text || '/12 present' ||
      coalesce(
        '; missing: ' ||
          string_agg(ep.table_name || '.' || ep.policy_name, ', ' order by ep.table_name, ep.policy_name)
            filter (where p.policyname is null),
        ''
      )
    ) as details
  from expected_policies ep
  left join pg_policies p
    on p.schemaname = 'public'
   and p.tablename = ep.table_name
   and p.policyname = ep.policy_name
),
columns_check as (
  select
    'room_snapshots has expected columns/types'::text as check_name,
    (count(*) filter (where c.column_name is not null) = 3) as passed,
    (
      (count(*) filter (where c.column_name is not null))::text || '/3 present' ||
      coalesce(
        '; missing or wrong type: ' ||
          string_agg(ec.column_name || ' ' || ec.data_type, ', ' order by ec.column_name)
            filter (where c.column_name is null),
        ''
      )
    ) as details
  from expected_columns ec
  left join information_schema.columns c
    on c.table_schema = 'public'
   and c.table_name = 'room_snapshots'
   and c.column_name = ec.column_name
   and c.data_type = ec.data_type
),
snapshot_policies_check as (
  select
    'room_snapshots has no client policies (service_role only)'::text as check_name,
    (count(*) = 0) as passed,
    (
      count(*)::text || ' policies found' ||
      coalesce(': ' || string_agg(policyname, ', ' order by policyname), '')
    ) as details
  from pg_policies
  where schemaname = 'public'
    and tablename = 'room_snapshots'
),
service_tables_policies_check as (
  select
    'search_cache + quota_log have no client policies (service_role only)'::text as check_name,
    (count(*) = 0) as passed,
    (
      count(*)::text || ' policies found' ||
      coalesce(': ' || string_agg(tablename || '.' || policyname, ', ' order by tablename, policyname), '')
    ) as details
  from pg_policies
  where schemaname = 'public'
    and tablename in ('search_cache', 'quota_log')
),
grants_check as (
  select
    'service_role can read/write room_snapshots'::text as check_name,
    (
      has_table_privilege('service_role', 'public.room_snapshots', 'SELECT') and
      has_table_privilege('service_role', 'public.room_snapshots', 'INSERT') and
      has_table_privilege('service_role', 'public.room_snapshots', 'UPDATE') and
      has_table_privilege('service_role', 'public.room_snapshots', 'DELETE')
    ) as passed,
    case
      when (
        has_table_privilege('service_role', 'public.room_snapshots', 'SELECT') and
        has_table_privilege('service_role', 'public.room_snapshots', 'INSERT') and
        has_table_privilege('service_role', 'public.room_snapshots', 'UPDATE') and
        has_table_privilege('service_role', 'public.room_snapshots', 'DELETE')
      ) then 'SELECT/INSERT/UPDATE/DELETE granted to service_role'
      else 'missing grants - run supabase/migrations/0003_room_snapshots_grants.sql'
    end as details
),
search_grants_check as (
  select
    'service_role can read/write search_cache + quota_log'::text as check_name,
    (
      has_table_privilege('service_role', 'public.search_cache', 'SELECT') and
      has_table_privilege('service_role', 'public.search_cache', 'INSERT') and
      has_table_privilege('service_role', 'public.search_cache', 'UPDATE') and
      has_table_privilege('service_role', 'public.search_cache', 'DELETE') and
      has_table_privilege('service_role', 'public.quota_log', 'SELECT') and
      has_table_privilege('service_role', 'public.quota_log', 'INSERT') and
      has_table_privilege('service_role', 'public.quota_log', 'UPDATE') and
      has_table_privilege('service_role', 'public.quota_log', 'DELETE')
    ) as passed,
    case
      when (
        has_table_privilege('service_role', 'public.search_cache', 'SELECT') and
        has_table_privilege('service_role', 'public.search_cache', 'INSERT') and
        has_table_privilege('service_role', 'public.search_cache', 'UPDATE') and
        has_table_privilege('service_role', 'public.search_cache', 'DELETE') and
        has_table_privilege('service_role', 'public.quota_log', 'SELECT') and
        has_table_privilege('service_role', 'public.quota_log', 'INSERT') and
        has_table_privilege('service_role', 'public.quota_log', 'UPDATE') and
        has_table_privilege('service_role', 'public.quota_log', 'DELETE')
      ) then 'SELECT/INSERT/UPDATE/DELETE granted to service_role on search_cache + quota_log'
      else 'missing grants - run supabase/migrations/0004_search_grants.sql'
    end as details
),
index_check as (
  select
    'room_snapshots updated_at index exists'::text as check_name,
    (count(*) = 1) as passed,
    (count(*)::text || '/1 index present') as details
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'room_snapshots'
    and indexname = 'room_snapshots_updated_at_idx'
),
feedback_columns_check as (
  select
    'feedback has expected columns/types'::text as check_name,
    (count(*) filter (where c.column_name is not null) = 8) as passed,
    (
      (count(*) filter (where c.column_name is not null))::text || '/8 present' ||
      coalesce(
        '; missing or wrong type: ' ||
          string_agg(ec.column_name || ' ' || ec.data_type, ', ' order by ec.column_name)
            filter (where c.column_name is null),
        ''
      )
    ) as details
  from (
    values
      ('id', 'uuid'),
      ('category', 'text'),
      ('message', 'text'),
      ('room_id', 'text'),
      ('current_track', 'text'),
      ('user_id', 'uuid'),
      ('session_id', 'text'),
      ('created_at', 'timestamp with time zone')
  ) as ec(column_name, data_type)
  left join information_schema.columns c
    on c.table_schema = 'public'
   and c.table_name = 'feedback'
   and c.column_name = ec.column_name
   and c.data_type = ec.data_type
),
feedback_policy_check as (
  select
    'feedback policy allows INSERT only for anon + authenticated'::text as check_name,
    (count(*) = 1) as passed,
    coalesce(
      string_agg(
        policyname || ' cmd=' || cmd || ' roles=' || array_to_string(roles, ','),
        '; ' order by policyname
      ),
      'no policy found'
    ) as details
  from pg_policies
  where schemaname = 'public'
    and tablename = 'feedback'
    and policyname = 'anyone can submit feedback'
    and cmd = 'INSERT'
    and 'anon' = any(roles)
    and 'authenticated' = any(roles)
),
feedback_grants_check as (
  select
    'feedback allows client INSERT only and service_role full access'::text as check_name,
    (
      has_table_privilege('anon', 'public.feedback', 'INSERT') and
      has_table_privilege('authenticated', 'public.feedback', 'INSERT') and
      not has_table_privilege('anon', 'public.feedback', 'SELECT') and
      not has_table_privilege('anon', 'public.feedback', 'UPDATE') and
      not has_table_privilege('anon', 'public.feedback', 'DELETE') and
      not has_table_privilege('authenticated', 'public.feedback', 'SELECT') and
      not has_table_privilege('authenticated', 'public.feedback', 'UPDATE') and
      not has_table_privilege('authenticated', 'public.feedback', 'DELETE') and
      has_table_privilege('service_role', 'public.feedback', 'SELECT') and
      has_table_privilege('service_role', 'public.feedback', 'INSERT') and
      has_table_privilege('service_role', 'public.feedback', 'UPDATE') and
      has_table_privilege('service_role', 'public.feedback', 'DELETE')
    ) as passed,
    case
      when (
        has_table_privilege('anon', 'public.feedback', 'INSERT') and
        has_table_privilege('authenticated', 'public.feedback', 'INSERT') and
        not has_table_privilege('anon', 'public.feedback', 'SELECT') and
        not has_table_privilege('anon', 'public.feedback', 'UPDATE') and
        not has_table_privilege('anon', 'public.feedback', 'DELETE') and
        not has_table_privilege('authenticated', 'public.feedback', 'SELECT') and
        not has_table_privilege('authenticated', 'public.feedback', 'UPDATE') and
        not has_table_privilege('authenticated', 'public.feedback', 'DELETE') and
        has_table_privilege('service_role', 'public.feedback', 'SELECT') and
        has_table_privilege('service_role', 'public.feedback', 'INSERT') and
        has_table_privilege('service_role', 'public.feedback', 'UPDATE') and
        has_table_privilege('service_role', 'public.feedback', 'DELETE')
      ) then 'anon/authenticated INSERT only; service_role SELECT/INSERT/UPDATE/DELETE'
      else 'missing or excessive grants - run supabase/migrations/0005_feedback.sql'
    end as details
),
feedback_index_check as (
  select
    'feedback created_at index exists'::text as check_name,
    (count(*) = 1) as passed,
    (count(*)::text || '/1 index present') as details
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'feedback'
    and indexname = 'feedback_created_at_idx'
),
feedback_feed_columns_check as (
  select
    'feedback_feed view exposes only public columns'::text as check_name,
    (
      count(*) = 5 and
      bool_and(column_name in ('id', 'category', 'message', 'current_track', 'created_at'))
    ) as passed,
    (
      count(*)::text || ' columns: ' ||
      coalesce(string_agg(column_name, ', ' order by ordinal_position), 'missing view')
    ) as details
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'feedback_feed'
),
feedback_feed_grants_check as (
  select
    'anon + authenticated can read feedback_feed only'::text as check_name,
    (
      has_table_privilege('anon', 'public.feedback_feed', 'SELECT') and
      has_table_privilege('authenticated', 'public.feedback_feed', 'SELECT') and
      not has_table_privilege('anon', 'public.feedback_feed', 'INSERT') and
      not has_table_privilege('anon', 'public.feedback_feed', 'UPDATE') and
      not has_table_privilege('anon', 'public.feedback_feed', 'DELETE') and
      not has_table_privilege('authenticated', 'public.feedback_feed', 'INSERT') and
      not has_table_privilege('authenticated', 'public.feedback_feed', 'UPDATE') and
      not has_table_privilege('authenticated', 'public.feedback_feed', 'DELETE')
    ) as passed,
    case
      when (
        has_table_privilege('anon', 'public.feedback_feed', 'SELECT') and
        has_table_privilege('authenticated', 'public.feedback_feed', 'SELECT') and
        not has_table_privilege('anon', 'public.feedback_feed', 'INSERT') and
        not has_table_privilege('anon', 'public.feedback_feed', 'UPDATE') and
        not has_table_privilege('anon', 'public.feedback_feed', 'DELETE') and
        not has_table_privilege('authenticated', 'public.feedback_feed', 'INSERT') and
        not has_table_privilege('authenticated', 'public.feedback_feed', 'UPDATE') and
        not has_table_privilege('authenticated', 'public.feedback_feed', 'DELETE')
      ) then 'SELECT granted to anon + authenticated; no view writes'
      else 'missing or excessive view grants - run supabase/migrations/0006_feedback_feed.sql'
    end as details
),
extension_check as (
  select
    'pgcrypto extension installed'::text as check_name,
    exists (select 1 from pg_extension where extname = 'pgcrypto') as passed,
    case
      when exists (select 1 from pg_extension where extname = 'pgcrypto')
        then 'installed'
      else 'missing - run supabase/migrations/0001_init.sql'
    end as details
)
select
  check_name,
  case when passed then 'PASS' else 'FAIL' end as status,
  details
from (
  select * from tables_check
  union all select * from rls_check
  union all select * from policies_check
  union all select * from columns_check
  union all select * from snapshot_policies_check
  union all select * from service_tables_policies_check
  union all select * from grants_check
  union all select * from search_grants_check
  union all select * from feedback_columns_check
  union all select * from feedback_policy_check
  union all select * from feedback_grants_check
  union all select * from feedback_index_check
  union all select * from feedback_feed_columns_check
  union all select * from feedback_feed_grants_check
  union all select * from index_check
  union all select * from extension_check
) checks
order by passed asc, check_name;
