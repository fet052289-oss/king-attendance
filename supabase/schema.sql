-- 國王才藝 出勤打卡＋薪資 — Supabase 資料庫結構
-- 用法：Supabase → SQL Editor → 貼上整份 → Run。只需執行一次。
-- 權限原則：員工只看得到自己的打卡、請假與自己可用的打卡地點；薪資資料（admin_kv）只有管理員讀得到。
-- 第一位註冊的人自動成為管理員，請小公主自己先註冊。

create extension if not exists pgcrypto;

-- ── 人員 ──
create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,  -- 登入帳號（還沒註冊的人為 null）
  email text,
  name text not null,
  kind text not null default '正職',
  role text not null default 'employee' check (role in ('employee','admin')),
  hire date,
  active boolean not null default true,
  consent_at timestamptz,
  created_at timestamptz not null default now()
);

-- ── 打卡地點：person_id 為 null 是「共用地點」（北區辦公室、常去的學校…），否則是個人地址 ──
create table if not exists sites (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references people(id) on delete cascade,
  name text not null,
  addr text,
  lat double precision,
  lng double precision,
  radius_m int not null default 200 check (radius_m between 20 and 5000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists sites_person_idx on sites(person_id);

-- ── 打卡紀錄 ──
create table if not exists punches (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  ts timestamptz not null default now(),
  date date not null,                 -- 台北日期
  min int not null,                   -- 台北時間（當日分鐘數）
  type text not null check (type in ('in','out','visit')),
  lat double precision, lng double precision,
  accuracy_m int,                     -- 定位精準度（公尺）
  distance_m int,                     -- 距最近打卡地點的距離
  site_name text,
  in_range boolean,
  address text,
  manual boolean not null default false,   -- 手動填寫位置（其他打卡／外面工作）→ 需管理員審核
  remote boolean not null default false,   -- 超出範圍、按「我在外面工作」
  place text,                              -- 手動填的所在位置
  purpose text,
  note text,
  review text not null default 'none' check (review in ('none','pending','ok','rejected')),
  review_note text,
  corrected boolean not null default false, -- 管理員補登
  demo boolean not null default false,
  device text,
  created_at timestamptz not null default now()
);
create index if not exists punches_person_date_idx on punches(person_id, date);
create unique index if not exists punches_one_in_out on punches(person_id, date, type) where type in ('in','out') and review <> 'rejected';

-- ── 請假 ──
create table if not exists leaves (
  id uuid primary key default gen_random_uuid(),
  no text not null,
  person_id uuid not null references people(id) on delete cascade,
  type text not null default 'leave',
  unit text not null check (unit in ('day','half_am','half_pm')),
  start_date date not null,
  end_date date not null,
  hours numeric not null,
  reported boolean not null default false,  -- 已經跟老闆報備過
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now()
);
create index if not exists leaves_person_idx on leaves(person_id, start_date);

-- ── 公司設定（所有登入者可讀，管理員可改）──
create table if not exists settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
);
insert into settings (id, data) values (1, '{"start":"10:00","end":"18:00","grace":10,"defaultRadius":200,"company":"皇藝文創有限公司","payday":5,"sickMode":"half","holExtra":{},"holOff":[]}')
  on conflict (id) do nothing;

-- ── 註冊邀請碼（只有管理員看得到）──
create table if not exists settings_private (
  id int primary key default 1 check (id = 1),
  invite_code text
);
insert into settings_private (id, invite_code) values (1, null) on conflict (id) do nothing;

-- ── 薪資與會計資料（只有管理員讀寫）：pay:<人員id>、adj:<年月>:<人員id>、payment:<年月>:<人員id>、slip:<年月> ──
create table if not exists admin_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ── 輔助函式 ──
create or replace function my_pid() returns uuid language sql stable security definer set search_path = public as
$$ select id from people where user_id = auth.uid() and active $$;
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from people where user_id = auth.uid() and active and role = 'admin') $$;

-- 員工同意定位說明
create or replace function give_consent() returns void language sql security definer set search_path = public as
$$ update people set consent_at = now() where user_id = auth.uid() $$;

-- 註冊時：檢查邀請碼、依姓名連結到既有人員；第一位註冊者成為管理員
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(trim(new.raw_user_meta_data->>'name'), '');
  v_inv text := coalesce(new.raw_user_meta_data->>'invite', '');
  v_code text;
  v_pid uuid;
  v_has_admin boolean;
begin
  select exists(select 1 from people where role = 'admin' and user_id is not null) into v_has_admin;
  select coalesce(invite_code, '') into v_code from settings_private where id = 1;
  if v_has_admin then
    if v_code = '' then raise exception 'REGISTRATION_CLOSED'; end if;
    if v_inv <> v_code then raise exception 'BAD_INVITE'; end if;
  end if;
  select id into v_pid from people where name = v_name and user_id is null order by created_at limit 1;
  if v_pid is null then
    insert into people (name, user_id, email, role) values (coalesce(v_name, new.email), new.id, new.email, case when v_has_admin then 'employee' else 'admin' end);
  else
    update people set user_id = new.id, email = new.email, role = case when v_has_admin then role else 'admin' end where id = v_pid;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ── RLS ──
alter table people enable row level security;
alter table sites enable row level security;
alter table punches enable row level security;
alter table leaves enable row level security;
alter table settings enable row level security;
alter table settings_private enable row level security;
alter table admin_kv enable row level security;

drop policy if exists people_read on people;
create policy people_read on people for select to authenticated using (is_admin() or user_id = auth.uid());
drop policy if exists people_admin on people;
create policy people_admin on people for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists sites_read on sites;
create policy sites_read on sites for select to authenticated using (is_admin() or person_id is null or person_id = my_pid());
drop policy if exists sites_admin on sites;
create policy sites_admin on sites for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists punches_read on punches;
create policy punches_read on punches for select to authenticated using (is_admin() or person_id = my_pid());
drop policy if exists punches_insert_own on punches;
create policy punches_insert_own on punches for insert to authenticated
  with check (person_id = my_pid() and corrected = false and demo = false
              and review in ('none','pending') and (manual = false or review = 'pending'));
drop policy if exists punches_admin on punches;
create policy punches_admin on punches for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists leaves_read on leaves;
create policy leaves_read on leaves for select to authenticated using (is_admin() or person_id = my_pid());
drop policy if exists leaves_insert_own on leaves;
create policy leaves_insert_own on leaves for insert to authenticated with check (person_id = my_pid() and status = 'pending' and reported);
drop policy if exists leaves_delete_own_pending on leaves;
create policy leaves_delete_own_pending on leaves for delete to authenticated using (person_id = my_pid() and status = 'pending');
drop policy if exists leaves_admin on leaves;
create policy leaves_admin on leaves for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists settings_read on settings;
create policy settings_read on settings for select to authenticated using (true);
drop policy if exists settings_admin on settings;
create policy settings_admin on settings for update to authenticated using (is_admin()) with check (is_admin());

drop policy if exists sp_admin on settings_private;
create policy sp_admin on settings_private for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists kv_admin on admin_kv;
create policy kv_admin on admin_kv for all to authenticated using (is_admin()) with check (is_admin());

-- ── 權限（沒勾自動授權時也能用）──
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table people, sites, punches, leaves, admin_kv, settings_private to authenticated;
grant select, update on table settings to authenticated;
grant execute on function my_pid(), is_admin(), give_consent() to authenticated;
revoke all on table people, sites, punches, leaves, settings, settings_private, admin_kv from anon;
revoke execute on function give_consent() from anon;
