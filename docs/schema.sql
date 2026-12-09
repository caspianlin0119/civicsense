-- =============================================================================
-- CivicSense — PostgreSQL / Supabase 迁移脚本
-- =============================================================================
-- 说明
--   1. 本仓库默认使用本地 JSON 存储（src/lib/db/store.ts），无需任何外部服务即可运行。
--   2. 本文件给出与领域类型（src/lib/types.ts）一一对应的生产级表结构、索引、
--      行级安全（RLS）策略与 Storage 策略，可直接在 Supabase SQL Editor 中执行。
--   3. 执行顺序：扩展 → 枚举 → 表 → 索引 → 触发器 → 视图 → 函数 → RLS → Storage。
--   4. 所有坐标统一 WGS84 / EPSG:4326；GeoJSON 坐标顺序为 [longitude, latitude]。
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. 扩展
-- -----------------------------------------------------------------------------
create extension if not exists postgis;
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. 枚举类型
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'report_category') then
    create type report_category as enum ('road_damage', 'overflowing_bins', 'other', 'uncertain');
  end if;
  if not exists (select 1 from pg_type where typname = 'report_status') then
    create type report_status as enum
      ('pending_review', 'confirmed', 'in_progress', 'resolved', 'invalid', 'duplicate');
  end if;
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type app_role as enum ('resident', 'reviewer', 'admin');
  end if;
  if not exists (select 1 from pg_type where typname = 'duplicate_review_status') then
    create type duplicate_review_status as enum ('pending', 'confirmed', 'dismissed');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. 基础函数
-- -----------------------------------------------------------------------------

-- 自动维护 updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- 确定性位置模糊：把坐标吸附到约 grid_m 米的网格，并叠加由 seed 决定的抖动。
-- 与 TypeScript 实现（src/lib/algorithms/geo.ts: privacyBlur）保持同一语义：
-- 同一报告永远得到同一个模糊点，因此地图不会在刷新后“跳动”。
create or replace function public.blur_point(
  p_lat double precision,
  p_lng double precision,
  p_seed text,
  p_grid_m double precision default 90
)
returns geography
language plpgsql
immutable
as $$
declare
  lat_step double precision := p_grid_m / 110574.0;
  lng_step double precision := p_grid_m / (111320.0 * cos(radians(p_lat)));
  jitter double precision := ((abs(hashtext(p_seed)) % 1000) / 1000.0 - 0.5) * 0.76;
  cell_lat double precision;
  cell_lng double precision;
begin
  if p_lng is null or p_lat is null then
    return null;
  end if;
  cell_lat := round(p_lat / lat_step) * lat_step + jitter * lat_step;
  cell_lng := round(p_lng / lng_step) * lng_step + jitter * lng_step;
  return st_setsrid(st_makepoint(cell_lng, cell_lat), 4326)::geography;
end $$;

-- 当前用户是否为审核/管理员（security definer 避免 RLS 递归）
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('reviewer', 'admin')
  );
$$;

-- -----------------------------------------------------------------------------
-- 3. 表结构
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '居民',
  role app_role not null default 'resident',
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  category report_category not null,
  confirmed_category report_category,
  description text not null default '' check (char_length(description) <= 600),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location_point geography(point, 4326) generated always as (
    st_setsrid(st_makepoint(longitude, latitude), 4326)::geography
  ) stored,
  public_location geography(point, 4326),
  location_accuracy_m integer check (location_accuracy_m is null or location_accuracy_m between 0 and 100000),
  location_source text not null default 'manual' check (location_source in ('geolocation', 'manual')),
  status report_status not null default 'pending_review',
  is_public boolean not null default false,
  review_note text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.report_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null default 0 check (size_bytes >= 0 and size_bytes <= 6291456),
  created_at timestamptz not null default now()
);

create table if not exists public.ai_classifications (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  category report_category not null,
  confidence numeric(4, 3) not null check (confidence between 0 and 1),
  reason text not null default '',
  model_name text not null,
  model_version text not null,
  available boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.duplicate_candidates (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  candidate_report_id uuid not null references public.reports (id) on delete cascade,
  distance_m numeric(8, 1) not null,
  time_gap_hours numeric(8, 1) not null,
  score numeric(4, 3) not null check (score between 0 and 1),
  reasons jsonb not null default '[]'::jsonb,
  review_status duplicate_review_status not null default 'pending',
  created_at timestamptz not null default now(),
  constraint duplicate_candidates_not_self check (report_id <> candidate_report_id)
);

create table if not exists public.priority_scores (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.reports (id) on delete cascade,
  severity numeric(3, 1) not null check (severity between 1 and 5),
  exposure numeric(3, 1) not null check (exposure between 1 and 5),
  frequency numeric(3, 1) not null check (frequency between 1 and 5),
  duration numeric(3, 1) not null check (duration between 1 and 5),
  cpi numeric(3, 2) not null check (cpi between 1 and 5),
  reason text not null default '',
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.report_status_history (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  old_status report_status,
  new_status report_status not null,
  changed_by uuid references auth.users (id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 4. 索引
-- -----------------------------------------------------------------------------
create index if not exists reports_location_idx on public.reports using gist (location_point);
create index if not exists reports_public_location_idx on public.reports using gist (public_location);
create index if not exists reports_status_idx on public.reports (status);
create index if not exists reports_created_at_idx on public.reports (created_at desc);
create index if not exists reports_public_idx on public.reports (is_public) where is_public;
create index if not exists report_images_report_idx on public.report_images (report_id);
create index if not exists ai_classifications_report_idx on public.ai_classifications (report_id);
create index if not exists duplicate_candidates_report_idx on public.duplicate_candidates (report_id);
create index if not exists report_status_history_report_idx on public.report_status_history (report_id, created_at);

-- 空间 + 时间联合查询（重复检测候选的粗筛）
create index if not exists reports_duplicate_lookup_idx
  on public.reports (category, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. 触发器
-- -----------------------------------------------------------------------------

drop trigger if exists reports_touch_updated_at on public.reports;
create trigger reports_touch_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();

-- 写入时计算隐私模糊位置；管理员不能通过手工传值绕过
create or replace function public.reports_set_public_location()
returns trigger
language plpgsql
as $$
begin
  new.public_location := public.blur_point(new.latitude, new.longitude, new.id::text, 90);
  return new;
end $$;

drop trigger if exists reports_public_location on public.reports;
create trigger reports_public_location
  before insert or update of latitude, longitude on public.reports
  for each row execute function public.reports_set_public_location();

-- 报告编号：CS-YYYY-#### （按年递增）
create sequence if not exists public.report_public_id_seq;

create or replace function public.reports_set_public_id()
returns trigger
language plpgsql
as $$
declare
  y text := to_char(now(), 'YYYY');
  n bigint;
begin
  if new.public_id is null or new.public_id = '' then
    n := nextval('public.report_public_id_seq');
    new.public_id := 'CS-' || y || '-' || lpad(n::text, 4, '0');
  end if;
  return new;
end $$;

drop trigger if exists reports_public_id on public.reports;
create trigger reports_public_id
  before insert on public.reports
  for each row execute function public.reports_set_public_id();

-- -----------------------------------------------------------------------------
-- 6. 公开视图（只暴露隐私模糊后的坐标）
-- -----------------------------------------------------------------------------
create or replace view public.public_map_points
with (security_invoker = true)
as
select
  r.id,
  r.public_id,
  coalesce(r.confirmed_category, r.category) as category,
  r.status,
  st_y(r.public_location::geometry) as latitude,
  st_x(r.public_location::geometry) as longitude,
  r.created_at,
  p.cpi,
  (select i.storage_path from public.report_images i
     where i.report_id = r.id order by i.created_at limit 1) as thumbnail
from public.reports r
left join public.priority_scores p on p.report_id = r.id
where r.is_public
  and r.status in ('confirmed', 'in_progress', 'resolved');

-- -----------------------------------------------------------------------------
-- 7. 行级安全（RLS）
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.report_images enable row level security;
alter table public.ai_classifications enable row level security;
alter table public.duplicate_candidates enable row level security;
alter table public.priority_scores enable row level security;
alter table public.report_status_history enable row level security;

-- ---- profiles ----
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
  for select using (id = auth.uid() or public.is_staff());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid());

-- 角色只能由已有管理员修改：普通用户更新自己时 role 必须保持不变
create or replace function public.profiles_guard_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role <> old.role and not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ) then
    raise exception '无权修改用户角色';
  end if;
  return new;
end $$;

drop trigger if exists profiles_role_guard on public.profiles;
create trigger profiles_role_guard
  before update on public.profiles
  for each row execute function public.profiles_guard_role();

-- ---- reports ----
drop policy if exists reports_select_public on public.reports;
create policy reports_select_public on public.reports
  for select using (
    (is_public and status in ('confirmed', 'in_progress', 'resolved'))
    or created_by = auth.uid()
    or public.is_staff()
  );

drop policy if exists reports_insert_resident on public.reports;
create policy reports_insert_resident on public.reports
  for insert with check (
    created_by = auth.uid()
    and status = 'pending_review'
    and is_public = false
    and confirmed_category is null
  );

-- 居民不能更新报告；状态更新必须经由服务端（service role）或 staff
drop policy if exists reports_update_staff on public.reports;
create policy reports_update_staff on public.reports
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists reports_delete_admin on public.reports;
create policy reports_delete_admin on public.reports
  for delete using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );

-- ---- report_images ----
drop policy if exists report_images_select on public.report_images;
create policy report_images_select on public.report_images
  for select using (
    exists (
      select 1 from public.reports r
      where r.id = report_images.report_id
        and ((r.is_public and r.status in ('confirmed', 'in_progress', 'resolved'))
             or r.created_by = auth.uid()
             or public.is_staff())
    )
  );

drop policy if exists report_images_insert on public.report_images;
create policy report_images_insert on public.report_images
  for insert with check (
    exists (
      select 1 from public.reports r
      where r.id = report_images.report_id and r.created_by = auth.uid()
    )
  );

-- ---- 仅 staff 可读的审核类数据 ----
drop policy if exists ai_classifications_staff on public.ai_classifications;
create policy ai_classifications_staff on public.ai_classifications
  for select using (public.is_staff());
drop policy if exists ai_classifications_insert_staff on public.ai_classifications;
create policy ai_classifications_insert_staff on public.ai_classifications
  for insert with check (public.is_staff());

drop policy if exists duplicate_candidates_staff on public.duplicate_candidates;
create policy duplicate_candidates_staff on public.duplicate_candidates
  for select using (public.is_staff());
drop policy if exists duplicate_candidates_update_staff on public.duplicate_candidates;
create policy duplicate_candidates_update_staff on public.duplicate_candidates
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists priority_scores_staff on public.priority_scores;
create policy priority_scores_staff on public.priority_scores
  for select using (public.is_staff());
drop policy if exists priority_scores_write_staff on public.priority_scores;
create policy priority_scores_write_staff on public.priority_scores
  for insert with check (public.is_staff());
drop policy if exists priority_scores_update_staff on public.priority_scores;
create policy priority_scores_update_staff on public.priority_scores
  for update using (public.is_staff()) with check (public.is_staff());

drop policy if exists status_history_staff on public.report_status_history;
create policy status_history_staff on public.report_status_history
  for select using (public.is_staff());
drop policy if exists status_history_insert_staff on public.report_status_history;
create policy status_history_insert_staff on public.report_status_history
  for insert with check (public.is_staff());

-- -----------------------------------------------------------------------------
-- 8. Storage：报告图片桶
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-images', 'report-images', false, 6291456,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists report_images_read on storage.objects;
create policy report_images_read on storage.objects
  for select using (
    bucket_id = 'report-images'
    and (public.is_staff() or owner = auth.uid())
  );

drop policy if exists report_images_upload on storage.objects;
create policy report_images_upload on storage.objects
  for insert with check (
    bucket_id = 'report-images'
    and auth.role() = 'authenticated'
    and (storage.extension(name) in ('jpg', 'jpeg', 'png', 'webp'))
  );

drop policy if exists report_images_delete_own on storage.objects;
create policy report_images_delete_own on storage.objects
  for delete using (
    bucket_id = 'report-images' and (owner = auth.uid() or public.is_staff())
  );

-- -----------------------------------------------------------------------------
-- 9. 视图与服务端 RPC（供 Next.js 仓储层调用）
-- -----------------------------------------------------------------------------
-- 服务端使用 service role 连接，RLS 会被绕过，因此可见性规则由应用层显式实现；
-- 这里的 RLS 是第二道防线，用于防住「把 anon key 暴露到浏览器」这类误用。

-- 9.1 报告视图：补齐隐私坐标的经纬度
--     （generated column 不能引用另一个 generated column，所以用视图展开）
create or replace view public.reports_api
with (security_invoker = true)
as
select
  r.*,
  st_y(r.public_location::geometry) as public_latitude,
  st_x(r.public_location::geometry) as public_longitude
from public.reports r;

-- 9.2 地图点位视图
--     公开行给模糊坐标；未审核行（仅 staff 可见）给精确坐标
create or replace view public.map_points_api
with (security_invoker = true)
as
select
  r.id,
  r.public_id,
  coalesce(r.confirmed_category, r.category)::text as category,
  r.status::text as status,
  case when r.is_public then st_y(r.public_location::geometry) else r.latitude end as latitude,
  case when r.is_public then st_x(r.public_location::geometry) else r.longitude end as longitude,
  r.created_at,
  coalesce(r.description, '') as description,
  r.is_public,
  (select i.storage_path from public.report_images i
     where i.report_id = r.id order by i.created_at limit 1) as thumbnail,
  p.cpi
from public.reports r
left join public.priority_scores p on p.report_id = r.id
where r.status <> 'invalid'
  and r.status <> 'duplicate';

-- 9.3 删除留痕表（只保留最小必要信息，不含照片与精确坐标）
create table if not exists public.report_deletion_log (
  id uuid primary key default gen_random_uuid(),
  report_public_id text not null,
  category report_category not null,
  status report_status not null,
  created_at timestamptz not null,
  deleted_by text not null,
  deleted_at timestamptz not null default now(),
  reason text not null,
  removed_images integer not null default 0
);

alter table public.report_deletion_log enable row level security;

drop policy if exists report_deletion_log_staff on public.report_deletion_log;
create policy report_deletion_log_staff on public.report_deletion_log
  for select using (public.is_staff());

-- 9.4 公开统计（解决时长需要读 staff-only 的状态历史，因此用 definer 函数）
create or replace function public.api_public_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with visible as (
    select * from public.reports
    where is_public and status in ('confirmed', 'in_progress', 'resolved')
  ),
  resolved_periods as (
    select r.id, min(h.created_at) - r.created_at as duration
    from public.reports r
    join public.report_status_history h
      on h.report_id = r.id and h.new_status = 'resolved'
    where r.status = 'resolved'
    group by r.id
  )
  select jsonb_build_object(
    'total', (select count(*) from visible),
    'resolved', (select count(*) from public.reports where status = 'resolved'),
    'pending', (select count(*) from public.reports where status = 'pending_review'),
    'inProgress', (select count(*) from public.reports where status = 'in_progress'),
    'averageHours', (
      select round(avg(extract(epoch from duration))::numeric / 3600.0, 2)
      from resolved_periods
    ),
    'coverageDays', (
      select greatest(1, round(extract(epoch from now() - min(created_at)) / 86400))::int
      from public.reports
    ),
    'byCategory', (
      select coalesce(jsonb_agg(jsonb_build_object('category', c, 'count', n) order by c), '[]'::jsonb)
      from (
        select coalesce(confirmed_category, category)::text as c, count(*) as n
        from visible group by 1
      ) s
    )
  );
$$;

-- 9.5 状态变更（事务：更新报告 + 写入状态历史）
create or replace function public.api_update_status(
  p_ref text,
  p_status text,
  p_note text,
  p_category text default null,
  p_actor text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.reports;
  previous public.report_status;
begin
  select * into target
  from public.reports
  where (p_ref ~* '^[0-9a-f-]{36}$' and id::text = p_ref)
     or lower(public_id) = lower(p_ref)
  limit 1;

  if target.id is null then
    raise exception '报告不存在' using errcode = 'P0002';
  end if;

  previous := target.status;

  update public.reports
     set status = p_status::public.report_status,
         confirmed_category = coalesce(
           nullif(p_category, '')::public.report_category,
           confirmed_category
         ),
         review_note = p_note,
         is_public = case
           when p_status in ('confirmed', 'in_progress', 'resolved') then true
           when p_status in ('invalid', 'duplicate') then false
           else is_public
         end,
         updated_at = now()
   where id = target.id;

  if previous::text <> p_status then
    insert into public.report_status_history (report_id, old_status, new_status, changed_by, note)
    values (target.id, previous, p_status::public.report_status, auth.uid(), p_note);
  end if;

  return jsonb_build_object(
    'ok', true,
    'public_id', target.public_id,
    'previous_status', previous,
    'actor', coalesce(p_actor, '')
  );
end $$;

-- 9.6 删除报告（事务：写留痕 + 级联删除）
create or replace function public.api_delete_report(
  p_ref text,
  p_actor text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.reports;
  image_count integer;
begin
  select * into target
  from public.reports
  where (p_ref ~* '^[0-9a-f-]{36}$' and id::text = p_ref)
     or lower(public_id) = lower(p_ref)
  limit 1;

  if target.id is null then
    raise exception '报告不存在' using errcode = 'P0002';
  end if;

  select count(*) into image_count from public.report_images where report_id = target.id;

  insert into public.report_deletion_log
    (report_public_id, category, status, created_at, deleted_by, reason, removed_images)
  values (
    target.public_id,
    coalesce(target.confirmed_category, target.category),
    target.status,
    target.created_at,
    p_actor,
    p_reason,
    image_count
  );

  delete from public.reports where id = target.id;

  return jsonb_build_object('public_id', target.public_id, 'removed_images', image_count);
end $$;

-- 9.7 执行权限：写操作只允许服务端角色
revoke all on function public.api_update_status(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.api_delete_report(text, text, text) from public, anon, authenticated;
grant execute on function public.api_update_status(text, text, text, text, text) to service_role;
grant execute on function public.api_delete_report(text, text, text) to service_role;

revoke all on function public.api_public_stats() from public;
grant execute on function public.api_public_stats() to anon, authenticated, service_role;

-- 9.8 公开数据的最小可见性（第二道防线）
--     公开报告的优先级与状态历史属于公开信息，但 AI 原始结果与重复候选仍然仅 staff 可见。
drop policy if exists priority_scores_public_read on public.priority_scores;
create policy priority_scores_public_read on public.priority_scores
  for select using (
    exists (
      select 1 from public.reports r
      where r.id = priority_scores.report_id
        and r.is_public
        and r.status in ('confirmed', 'in_progress', 'resolved')
    )
  );

drop policy if exists status_history_public_read on public.report_status_history;
create policy status_history_public_read on public.report_status_history
  for select using (
    exists (
      select 1 from public.reports r
      where r.id = report_status_history.report_id
        and ((r.is_public and r.status in ('confirmed', 'in_progress', 'resolved'))
             or r.created_by = auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 10. 常用查询示例
-- -----------------------------------------------------------------------------
-- 9.1 视野范围内公开点位（把地图 bbox 传给 PostGIS）
--   select * from public.public_map_points
--   where st_intersects(
--     st_makeenvelope(:min_lng, :min_lat, :max_lng, :max_lat, 4326)::geography,
--     st_setsrid(st_makepoint(longitude, latitude), 4326)::geography
--   )
--   limit 300;
--
-- 9.2 重复候选粗筛：同一类别、14 天内、45 米内
--   select r.id, st_distance(a.location_point, b.location_point) as distance_m
--   from public.reports a
--   join public.reports b
--     on b.id <> a.id
--    and b.category = a.category
--    and b.created_at > a.created_at - interval '14 days'
--   where a.id = :report_id
--     and st_dwithin(a.location_point, b.location_point, 45);
--
-- 9.3 25 米网格热力聚合
--   select st_snaptogrid(public_location::geometry, 0.00025) as cell,
--          count(*) as reports, avg(p.cpi) as avg_cpi
--   from public.reports r
--   left join public.priority_scores p on p.report_id = r.id
--   where r.is_public and r.status <> 'duplicate'
--   group by cell order by reports desc limit 200;
-- =============================================================================
