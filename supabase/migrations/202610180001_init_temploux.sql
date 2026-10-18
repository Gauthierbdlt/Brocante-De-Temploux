-- Core data model for the Brocante de Temploux application.
-- All private records are protected by RLS; clients must never use a service key.

create schema if not exists private;

create type public.member_role as enum ('exhibitor', 'staff', 'admin');
create type public.booking_day as enum ('saturday', 'sunday', 'both');
create type public.reservation_status as enum ('submitted', 'confirmed', 'paid', 'cancelled');
create type public.zone_unit as enum ('m2', 'meter');

create table public.events (
  id uuid primary key default gen_random_uuid(),
  edition integer not null unique,
  title text not null,
  starts_on date not null,
  ends_on date not null,
  registration_open boolean not null default false,
  created_at timestamptz not null default now(),
  constraint events_date_order check (ends_on >= starts_on)
);

-- The next public edition on the official calendar. Registration remains closed
-- until the organization configures its rates and locations.
insert into public.events (edition, title, starts_on, ends_on, registration_open)
values (2027, '48e Brocante de Temploux', '2027-08-21', '2027-08-22', false)
on conflict (edition) do nothing;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  phone text not null check (length(trim(phone)) >= 7),
  role public.member_role not null default 'exhibitor',
  exhibitor_code text not null unique,
  created_at timestamptz not null default now()
);

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  code text not null,
  name text not null,
  address text not null,
  unit public.zone_unit not null default 'm2',
  price_saturday numeric(10,2) not null check (price_saturday >= 0),
  price_sunday numeric(10,2) not null check (price_sunday >= 0),
  price_both numeric(10,2) not null check (price_both >= 0),
  capacity_units numeric(10,2) check (capacity_units is null or capacity_units > 0),
  single_day_only boolean not null default false,
  map_x numeric(5,2) check (map_x is null or map_x between 0 and 100),
  map_y numeric(5,2) check (map_y is null or map_y between 0 and 100),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (event_id, code)
);

create table public.stands (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones(id) on delete cascade,
  code text not null,
  description text,
  capacity_units numeric(10,2) check (capacity_units is null or capacity_units > 0),
  map_x numeric(5,2) check (map_x is null or map_x between 0 and 100),
  map_y numeric(5,2) check (map_y is null or map_y between 0 and 100),
  active boolean not null default true,
  unique (zone_id, code)
);

create or replace function private.validate_reservation_stand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_stand_capacity numeric(10,2);
begin
  if new.stand_id is null or new.status = 'cancelled' then return new; end if;
  select z.event_id, s.capacity_units into v_event_id, v_stand_capacity
  from public.stands s join public.zones z on z.id = s.zone_id
  where s.id = new.stand_id and s.zone_id = new.zone_id
  for update of s;
  if not found or v_event_id <> new.event_id then
    raise exception 'Le stand doit appartenir à la zone et à l’édition de la réservation.';
  end if;
  if v_stand_capacity is not null and new.quantity > v_stand_capacity then
    raise exception 'La quantité demandée dépasse la capacité de ce stand.';
  end if;
  if exists (
    select 1 from public.reservations r
    where r.stand_id = new.stand_id and r.event_id = new.event_id
      and r.id <> new.id and r.status <> 'cancelled'
      and (new.booking_day = 'both' or r.booking_day = 'both' or r.booking_day = new.booking_day)
  ) then
    raise exception 'Ce stand est déjà attribué sur cette période.';
  end if;
  return new;
end;
$$;

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  owner_id uuid not null references public.profiles(id),
  zone_id uuid not null references public.zones(id),
  stand_id uuid references public.stands(id) on delete set null,
  exhibitor_code text not null,
  reservation_code text not null unique,
  booking_day public.booking_day not null,
  quantity numeric(10,2) not null check (quantity > 0),
  unit public.zone_unit not null,
  amount numeric(10,2) not null check (amount >= 0),
  status public.reservation_status not null default 'submitted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reservations_owner_idx on public.reservations (owner_id, created_at desc);
create index reservations_zone_idx on public.reservations (zone_id, booking_day, status);
create index reservations_event_idx on public.reservations (event_id, status);

create table public.staff_missions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  code text not null,
  title text not null,
  location text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer check (capacity is null or capacity > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (event_id, code)
);

create table public.staff_assignments (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.staff_missions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (mission_id, profile_id)
);

create trigger validate_reservation_stand_before_write
  before insert or update of stand_id, zone_id, event_id, booking_day, quantity, status on public.reservations
  for each row execute function private.validate_reservation_stand();

create or replace function private.has_role(required_role public.member_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = required_role
  );
$$;

create or replace function private.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, first_name, last_name, phone, exhibitor_code)
  values (
    new.id,
    new.email,
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'last_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    'BT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  );
  return new;
end;
$$;

create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function private.create_profile_for_auth_user();

create or replace function public.submit_reservation(
  p_event_id uuid,
  p_zone_id uuid,
  p_booking_day public.booking_day,
  p_quantity numeric
)
returns table (id uuid, reservation_code text, amount numeric, unit public.zone_unit)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_event public.events%rowtype;
  v_zone public.zones%rowtype;
  v_rate numeric(10,2);
  v_load numeric(10,2);
  v_id uuid;
  v_code text;
begin
  if v_user_id is null then raise exception 'Connecte-toi avant de réserver.'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'La quantité doit être supérieure à zéro.'; end if;

  select * into v_profile from public.profiles where profiles.id = v_user_id;
  select * into v_event from public.events where events.id = p_event_id;
  if not found or not v_event.registration_open then raise exception 'Les réservations ne sont pas ouvertes pour cette édition.'; end if;

  -- Lock the zone so simultaneous requests cannot exceed its configured capacity.
  select * into v_zone from public.zones
    where zones.id = p_zone_id and zones.event_id = p_event_id and zones.active
    for update;
  if not found then raise exception 'Cette zone n’est pas disponible.'; end if;

  if p_booking_day = 'both' and v_zone.single_day_only then
    raise exception 'Cette zone est réservée aux exposants présents un seul jour.';
  elsif p_booking_day <> 'both' and not v_zone.single_day_only then
    raise exception 'Les emplacements pour un seul jour sont proposés dans le circuit prévu à cet effet.';
  end if;

  v_rate := case p_booking_day
    when 'saturday' then v_zone.price_saturday
    when 'sunday' then v_zone.price_sunday
    when 'both' then v_zone.price_both
  end;

  if v_zone.capacity_units is not null then
    if p_booking_day = 'saturday' then
      select coalesce(sum(r.quantity), 0) into v_load from public.reservations r
      where r.zone_id = p_zone_id and r.status <> 'cancelled' and r.booking_day in ('saturday','both');
    elsif p_booking_day = 'sunday' then
      select coalesce(sum(r.quantity), 0) into v_load from public.reservations r
      where r.zone_id = p_zone_id and r.status <> 'cancelled' and r.booking_day in ('sunday','both');
    else
      select greatest(
        coalesce(sum(r.quantity) filter (where r.booking_day in ('saturday','both')), 0),
        coalesce(sum(r.quantity) filter (where r.booking_day in ('sunday','both')), 0)
      ) into v_load from public.reservations r
      where r.zone_id = p_zone_id and r.status <> 'cancelled';
    end if;
    if v_load + p_quantity > v_zone.capacity_units then raise exception 'La capacité de cette zone est atteinte.'; end if;
  end if;

  v_id := gen_random_uuid();
  v_code := v_profile.exhibitor_code || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
  insert into public.reservations (id, event_id, owner_id, zone_id, exhibitor_code, reservation_code, booking_day, quantity, unit, amount)
  values (v_id, p_event_id, v_user_id, p_zone_id, v_profile.exhibitor_code, v_code, p_booking_day, p_quantity, v_zone.unit, round(v_rate * p_quantity, 2));
  return query select v_id, v_code, round(v_rate * p_quantity, 2), v_zone.unit;
end;
$$;

create or replace function public.join_staff_mission(p_mission_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_mission public.staff_missions%rowtype;
  v_assignment_id uuid;
  v_count integer;
begin
  if v_user_id is null then raise exception 'Connecte-toi pour choisir une mission.'; end if;
  if not private.has_role('staff') and not private.has_role('admin') then raise exception 'Ce compte n’a pas le rôle staff.'; end if;
  select * into v_mission from public.staff_missions where id = p_mission_id and active for update;
  if not found then raise exception 'Cette mission n’est plus disponible.'; end if;
  if exists (select 1 from public.staff_assignments where mission_id = p_mission_id and profile_id = v_user_id) then
    raise exception 'Tu es déjà inscrit à cette mission.';
  end if;
  select count(*) into v_count from public.staff_assignments where mission_id = p_mission_id;
  if v_mission.capacity is not null and v_count >= v_mission.capacity then raise exception 'Cette mission est complète.'; end if;
  insert into public.staff_assignments (mission_id, profile_id) values (p_mission_id, v_user_id) returning id into v_assignment_id;
  return v_assignment_id;
end;
$$;

-- Returns aggregate availability only; staff names and contact details remain private.
create or replace function public.list_staff_mission_availability(p_event_id uuid)
returns table (
  id uuid, code text, title text, location text, starts_at timestamptz,
  ends_at timestamptz, capacity integer, assigned_count bigint, active boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.code, m.title, m.location, m.starts_at, m.ends_at, m.capacity,
    (select count(*) from public.staff_assignments a where a.mission_id = m.id), m.active
  from public.staff_missions m
  where m.event_id = p_event_id and m.active
  order by m.starts_at;
$$;

alter table public.events enable row level security;
alter table public.profiles enable row level security;
alter table public.zones enable row level security;
alter table public.stands enable row level security;
alter table public.reservations enable row level security;
alter table public.staff_missions enable row level security;
alter table public.staff_assignments enable row level security;

revoke all on public.events, public.profiles, public.zones, public.stands, public.reservations, public.staff_missions, public.staff_assignments from anon, authenticated;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.has_role(public.member_role) to authenticated;

grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;
grant select on public.zones, public.stands to anon, authenticated;
grant insert, update, delete on public.zones, public.stands to authenticated;
grant select, update (first_name, last_name, phone) on public.profiles to authenticated;
grant select, update (status, stand_id) on public.reservations to authenticated;
grant select, insert, update, delete on public.staff_missions to authenticated;
grant select on public.staff_assignments to authenticated;

create policy events_read on public.events for select to anon, authenticated using (true);
create policy events_admin_manage on public.events for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));

create policy profiles_read_self_or_admin on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.has_role('admin'));
create policy profiles_update_self_or_admin on public.profiles for update to authenticated
  using (id = (select auth.uid()) or private.has_role('admin'))
  with check (id = (select auth.uid()) or private.has_role('admin'));

create policy zones_public_read_active on public.zones for select to anon
  using (active);
create policy zones_authenticated_read_active on public.zones for select to authenticated
  using (active or private.has_role('admin'));
create policy zones_admin_manage on public.zones for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));

create policy stands_public_read_active on public.stands for select to anon
  using (active);
create policy stands_authenticated_read_active on public.stands for select to authenticated
  using (active or private.has_role('admin'));
create policy stands_admin_manage on public.stands for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));

create policy reservations_read_owner_or_admin on public.reservations for select to authenticated
  using (owner_id = (select auth.uid()) or private.has_role('admin'));
create policy reservations_admin_update on public.reservations for update to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));

create policy missions_read_active on public.staff_missions for select to authenticated
  using (active or private.has_role('admin'));
create policy missions_admin_manage on public.staff_missions for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
create policy assignments_read_owner_or_admin on public.staff_assignments for select to authenticated
  using (profile_id = (select auth.uid()) or private.has_role('admin'));

revoke all on function private.create_profile_for_auth_user() from public, anon, authenticated;
revoke all on function private.validate_reservation_stand() from public, anon, authenticated;
revoke all on function public.submit_reservation(uuid, uuid, public.booking_day, numeric) from public, anon;
revoke all on function public.join_staff_mission(uuid) from public, anon;
revoke all on function public.list_staff_mission_availability(uuid) from public, anon;
grant execute on function public.submit_reservation(uuid, uuid, public.booking_day, numeric) to authenticated;
grant execute on function public.join_staff_mission(uuid) to authenticated;
grant execute on function public.list_staff_mission_availability(uuid) to authenticated;
