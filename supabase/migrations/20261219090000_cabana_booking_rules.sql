-- Cabane: 9:00 do zalaska, PD1 9:00-15:00, PD2 15:00 do zalaska, i pravila rezervacija
-- po dijelu dana. Rezervacija na karti za više dana odjednom, s e-mailom i napomenom.
--
-- 1. Dio dana može imati vlastita pravila rezervacija (koliko dana unaprijed, otvaranje,
--    zatvaranje, rok dolaska). Bez njih vrijede pravila predmeta, pa objekta.
-- 2. Cabane (odluka 7. 12. 2026.): rezervacije 7 dana unaprijed; za današnji dan zatvaraju se
--    u 8:00. PD2 se rezervira samo za današnji dan, od 12:00 do kraja dana.
-- 3. request_reservation: više dana odjednom (p_dates), obavezno ime i e-mail, broj mobitela
--    nije obavezan, napomena gosta (p_note) sprema se uz rezervaciju.

-- ===========================================================================
-- 1. Pravila po dijelu dana
-- ===========================================================================

alter table public.item_type_slots
  add column booking_opens_days_before smallint check (booking_opens_days_before between 0 and 60),
  add column booking_opens_at time,
  add column booking_closes_at time,
  add column reservation_hold_until time;

comment on column public.item_type_slots.booking_opens_days_before is
  'null = pravilo predmeta. 0 = rezervira se samo na isti dan.';

alter table public.bookings
  add column customer_email text check (customer_email is null or length(customer_email) <= 200);

-- Djelatnik i vlasnik vide e-mail gosta uz rezervaciju (stupci tablice dopušteni su pojedinačno).
grant select (customer_email) on public.bookings to authenticated;

-- Pravila za predmet i (neobavezno) dio dana: dio dana, pa predmet, pa objekt.
-- Rok dolaska 23:59:59 znači "vrijedi do kraja dana" (bez roka), i nadjačava rok predmeta.
create function public.effective_booking_rules(p_item_type_id uuid, p_slot_id uuid)
returns table (hold_until time, opens_days_before smallint, opens_at time, closes_at time)
language sql stable security definer
set search_path = ''
as $$
  select
    nullif(coalesce(s.reservation_hold_until, t.reservation_hold_until, b.reservation_hold_until),
           time '23:59:59'),
    coalesce(s.booking_opens_days_before, t.booking_opens_days_before, b.booking_opens_days_before),
    coalesce(s.booking_opens_at, t.booking_opens_at, b.booking_opens_at),
    coalesce(s.booking_closes_at, t.booking_closes_at, b.booking_closes_at,
             s.reservation_hold_until, t.reservation_hold_until, b.reservation_hold_until)
  from public.item_types t
  join public.businesses b on b.id = t.business_id
  left join public.item_type_slots s on s.id = p_slot_id and s.item_type_id = t.id
  where t.id = p_item_type_id;
$$;

revoke execute on function public.effective_booking_rules(uuid, uuid) from public, anon;

create function public.booking_window(p_item_type_id uuid, p_date date, p_slot_id uuid)
returns table (opens_at timestamptz, closes_at timestamptz)
language sql stable
set search_path = ''
as $$
  select
    ((p_date - r.opens_days_before) + r.opens_at) at time zone 'Europe/Zagreb',
    coalesce((p_date + r.closes_at) at time zone 'Europe/Zagreb', public.local_midnight(p_date + 1))
  from public.effective_booking_rules(p_item_type_id, p_slot_id) r;
$$;

drop function public.reservation_availability(uuid, date);

-- Stanje rezervacija za vrstu predmeta, dan i dio dana.
-- state: open, not_yet_open (opens_at kaže kada), closed (za danas dođite izravno), unavailable.
create function public.reservation_availability(p_item_type_id uuid, p_date date, p_slot_id uuid default null)
returns table (state text, opens_at timestamptz, closes_at timestamptz, hold_until timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  t public.item_types;
  biz public.businesses;
  w record;
  r record;
begin
  select * into t from public.item_types where id = p_item_type_id and archived_at is null;
  select * into biz from public.businesses where id = t.business_id;
  if t.id is null or not t.reservable or not biz.reservations_enabled
     or not public.business_is_listed(biz.is_published, biz.approved_at, biz.is_demo, biz.subscription_until)
     or p_date < (now() at time zone 'Europe/Zagreb')::date
     or (p_slot_id is not null and not exists (
           select 1 from public.item_type_slots s
           where s.id = p_slot_id and s.item_type_id = t.id and s.archived_at is null and s.reservable)) then
    return query select 'unavailable'::text, null::timestamptz, null::timestamptz, null::timestamptz;
    return;
  end if;

  select * into w from public.booking_window(t.id, p_date, p_slot_id);
  select * into r from public.effective_booking_rules(t.id, p_slot_id);

  return query select
    case when now() < w.opens_at then 'not_yet_open' when now() >= w.closes_at then 'closed' else 'open' end,
    w.opens_at,
    w.closes_at,
    case when r.hold_until is null then null else (p_date + r.hold_until) at time zone 'Europe/Zagreb' end;
end;
$$;

revoke execute on function public.reservation_availability(uuid, date, uuid) from public;
grant execute on function public.reservation_availability(uuid, date, uuid) to anon, authenticated;

-- Rok dolaska uzima u obzir i dio dana.
CREATE OR REPLACE FUNCTION public.bookings_prepare()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_item_type_id uuid;
  v_hold time;
  v_range tstzrange;
begin
  select business_id, item_type_id into new.business_id, v_item_type_id
  from public.units where id = new.unit_id;

  if new.slot_id is not null then
    if not exists (
      select 1 from public.item_type_slots
      where id = new.slot_id and item_type_id = v_item_type_id
    ) then
      raise exception 'Dio dana ne pripada ovoj vrsti predmeta';
    end if;
    v_range := public.slot_range(new.slot_id, new.service_date);
    new.starts_at := coalesce(new.starts_at, lower(v_range));
    new.ends_at := coalesce(new.ends_at, upper(v_range));
  else
    new.starts_at := coalesce(new.starts_at, public.local_midnight(new.service_date));
    new.ends_at := coalesce(new.ends_at, public.local_midnight(new.service_date + 1));
  end if;

  if tg_op = 'INSERT' then
    -- Cijenu iz cjenika mijenja samo vlasnik ili voditelj (6.1.4, 6.3.2).
    if new.price_cents is null or not public.is_business_manager(new.business_id) then
      new.price_cents := public.catalog_price(new.unit_id, new.slot_id);
    end if;

    -- Rok dolaska: vrsta predmeta, a ako ga nema, objekt (6.2.2).
    if new.status = 'reserved' and new.hold_until is null then
      select hold_until into v_hold from public.effective_booking_rules(v_item_type_id, new.slot_id);
      if v_hold is not null then
        new.hold_until := (new.service_date + v_hold) at time zone 'Europe/Zagreb';
      end if;
    end if;

    if new.status = 'sold' then
      new.checked_in_at := coalesce(new.checked_in_at, greatest(now(), new.starts_at));
    end if;
  else
    if new.price_cents is distinct from old.price_cents and not public.is_business_manager(new.business_id)
       and current_user in ('authenticated', 'anon') then
      raise exception 'Cijenu može promijeniti samo vlasnik ili voditelj' using errcode = '42501';
    end if;
    -- Gost je stigao.
    if new.status = 'sold' and old.status = 'reserved' then
      new.checked_in_at := coalesce(new.checked_in_at, now());
    end if;
    if new.status = 'cancelled' and old.status <> 'cancelled' and new.cancelled_by is null then
      new.cancelled_by := 'business';
    end if;
  end if;

  if new.status = 'sold' then
    new.hold_until := null;
  end if;

  return new;
end;
$function$;

-- ===========================================================================
-- 2. Cabane: 9:00, 15:00, zalazak i pravila rezervacija
-- ===========================================================================

create or replace function public.add_cabana_slots(p_item_type_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at, sort_order,
                                      reservable, booking_opens_days_before, booking_opens_at,
                                      booking_closes_at, reservation_hold_until)
  select t.id, t.business_id, s.name, s.starts_at, s.ends_at, s.sort_order,
         t.reservable, s.days, s.opens, s.closes, s.hold
  from public.item_types t
  cross join (values
    ('Cijeli dan', time '09:00', null::time, 0, null::smallint, null::time, null::time, null::time),
    ('PD1', time '09:00', time '15:00', 1, null, null, null, null),
    ('PD2', time '15:00', null::time, 2, 0::smallint, time '12:00', time '23:59:59', time '23:59:59')
  ) as s(name, starts_at, ends_at, sort_order, days, opens, closes, hold)
  where t.id = p_item_type_id
    and not exists (
      select 1 from public.item_type_slots x
      where x.item_type_id = t.id and x.archived_at is null and lower(x.name) = lower(s.name)
    );
$$;

-- Nove cabane: 7 dana unaprijed, za današnji dan do 8:00.
create function public.item_types_cabana_rules() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.template_key = 'cabana' and new.tracking = 'units' then
    new.booking_opens_days_before := coalesce(new.booking_opens_days_before, 7);
    new.booking_opens_at := coalesce(new.booking_opens_at, '00:00');
    new.booking_closes_at := coalesce(new.booking_closes_at, '08:00');
  end if;
  return new;
end;
$$;

create trigger item_types_cabana_rules before insert on public.item_types
  for each row execute function public.item_types_cabana_rules();

-- Postojeće cabane iz predloška.
update public.item_types t
set booking_opens_days_before = 7, booking_opens_at = '00:00', booking_closes_at = '08:00'
where t.template_key = 'cabana' and t.tracking = 'units' and t.archived_at is null;

update public.item_type_slots s
set starts_at = '09:00', ends_at = null
from public.item_types t
where t.id = s.item_type_id and t.template_key = 'cabana' and s.archived_at is null
  and lower(s.name) = 'cijeli dan' and s.starts_at = '08:00' and s.ends_at is null;

update public.item_type_slots s
set starts_at = '09:00', ends_at = '15:00'
from public.item_types t
where t.id = s.item_type_id and t.template_key = 'cabana' and s.archived_at is null
  and s.name = 'PD1' and s.starts_at = '08:00' and s.ends_at = '13:00';

update public.item_type_slots s
set starts_at = '15:00', ends_at = null
from public.item_types t
where t.id = s.item_type_id and t.template_key = 'cabana' and s.archived_at is null
  and s.name = 'PD2' and s.starts_at = '13:00' and s.ends_at is null;

update public.item_type_slots s
set booking_opens_days_before = 0, booking_opens_at = '12:00', booking_closes_at = '23:59:59',
    reservation_hold_until = '23:59:59', reservable = t.reservable
from public.item_types t
where t.id = s.item_type_id and t.template_key = 'cabana' and s.archived_at is null
  and s.name = 'PD2' and s.starts_at = '15:00' and s.booking_opens_days_before is null;

update public.item_type_slots s
set reservable = t.reservable
from public.item_types t
where t.id = s.item_type_id and t.template_key = 'cabana' and s.archived_at is null
  and s.name in ('Cijeli dan', 'PD1') and not s.reservable;

-- ===========================================================================
-- 3. Rezervacija s karte: više dana, e-mail, napomena
-- ===========================================================================

drop function public.request_reservation(uuid, date, text, text, boolean, uuid[], integer, uuid);

-- Rezervacija iz turističke aplikacije (3.1 T4, 6.2).
--   * jedan ili više dana (p_dates, inače p_date), isti predmeti i dio dana svaki dan
--   * gost bira sam: p_unit_ids; automatski: p_quantity
--   * obavezno ime i e-mail; mobitel neobavezan; napomena do 500 znakova
--   * jedna aktivna rezervacija po objektu za isti dan (po mobitelu ili e-mailu); blokirani brojevi odbijeni
--   * vraća public_token za poveznicu "Moja rezervacija"
create function public.request_reservation(
  p_item_type_id uuid,
  p_date date,
  p_customer_name text,
  p_customer_phone text default null,
  p_accepted_terms boolean default false,
  p_unit_ids uuid[] default null,
  p_quantity integer default 1,
  p_slot_id uuid default null,
  p_email text default null,
  p_note text default null,
  p_dates date[] default null
)
returns table (group_id uuid, public_token text, unit_labels text[], hold_until timestamptz, note text)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  t public.item_types;
  biz public.businesses;
  v_slot public.item_type_slots;
  v_avail record;
  v_phone text := nullif(public.normalize_phone(coalesce(p_customer_phone, '')), '');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_dates date[];
  v_day date;
  v_group uuid := gen_random_uuid();
  v_token text := encode(extensions.gen_random_bytes(18), 'hex');
  v_range tstzrange;
  v_units uuid[];
  v_all_units uuid[] := '{}';
  v_labels text[];
  v_hold timestamptz;
  v_first_hold timestamptz;
  v_unit uuid;
begin
  if not coalesce(p_accepted_terms, false) then
    raise exception 'Potvrdite da razumijete uvjete rezervacije';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2
     or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then
    raise exception 'Upišite ime i e-mail';
  end if;
  if v_phone is not null and length(v_phone) < 8 then
    raise exception 'Broj mobitela nije ispravan';
  end if;
  if v_note is not null and length(v_note) > 500 then
    raise exception 'Napomena može imati najviše 500 znakova';
  end if;

  select array_agg(d order by d) into v_dates
  from (select distinct d from unnest(coalesce(p_dates, array[p_date])) d where d is not null) x;
  if coalesce(cardinality(v_dates), 0) = 0 then
    raise exception 'Odaberite dan';
  end if;
  if cardinality(v_dates) > 14 then
    raise exception 'Najviše 14 dana u jednoj rezervaciji';
  end if;

  select * into t from public.item_types where id = p_item_type_id and archived_at is null;
  select * into biz from public.businesses where id = t.business_id;

  if t.id is null or not t.reservable or not biz.reservations_enabled
     or not public.business_is_listed(biz.is_published, biz.approved_at, biz.is_demo, biz.subscription_until) then
    raise exception 'Ovaj objekt ne prima rezervacije';
  end if;

  if p_slot_id is not null then
    select * into v_slot from public.item_type_slots
    where id = p_slot_id and item_type_id = t.id and archived_at is null;
    if v_slot.id is null or not v_slot.reservable then
      raise exception 'Taj dio dana ne može se rezervirati';
    end if;
  elsif exists (select 1 from public.item_type_slots where item_type_id = t.id and archived_at is null) then
    raise exception 'Odaberite dio dana';
  end if;

  if v_phone is not null and exists (
    select 1 from public.blocked_phones where business_id = biz.id and phone = v_phone
  ) then
    raise exception 'Rezervacija s ovim brojem nije moguća. Javite se objektu telefonom.';
  end if;

  if t.assignment_mode = 'guest_choice' then
    if p_unit_ids is null or cardinality(p_unit_ids) = 0 then
      raise exception 'Odaberite mjesto';
    end if;
    if cardinality(p_unit_ids) > 10 then
      raise exception 'Najviše 10 mjesta po rezervaciji';
    end if;
  elsif p_quantity is null or p_quantity < 1 or p_quantity > 10 then
    raise exception 'Količina mora biti između 1 i 10';
  end if;

  perform public.release_expired_reservations();

  foreach v_day in array v_dates loop
    select * into v_avail from public.reservation_availability(t.id, v_day, p_slot_id);
    if v_avail.state = 'not_yet_open' then
      raise exception 'Rezervacije za % otvaraju se %', to_char(v_day, 'DD.MM.'),
        to_char(v_avail.opens_at at time zone 'Europe/Zagreb', 'DD.MM. "u" HH24:MI');
    elsif v_avail.state <> 'open' then
      raise exception 'Za % rezervacije su zatvorene, dođite izravno', to_char(v_day, 'DD.MM.');
    end if;
    -- Rok dolaska je već prošao (rezervacija bi odmah istekla).
    if v_avail.hold_until is not null and v_avail.hold_until <= now() then
      raise exception 'Za % rezervacije su zatvorene, dođite izravno', to_char(v_day, 'DD.MM.');
    end if;

    if exists (
      select 1 from public.bookings
      where business_id = biz.id and service_date = v_day and status = 'reserved'
        and source = 'tourist_app'
        and ((v_phone is not null and public.normalize_phone(customer_phone) = v_phone)
             or lower(customer_email) = v_email)
    ) then
      raise exception 'Već imate rezervaciju za %', to_char(v_day, 'DD.MM.');
    end if;

    v_range := coalesce(
      public.slot_range(p_slot_id, v_day),
      tstzrange(public.local_midnight(v_day), public.local_midnight(v_day + 1), '[)')
    );

    if t.assignment_mode = 'guest_choice' then
      select array_agg(u.id order by u.position) into v_units
      from public.units u
      where u.id = any (p_unit_ids) and u.item_type_id = t.id and u.is_active;
      if coalesce(cardinality(v_units), 0) <> cardinality(p_unit_ids) then
        raise exception 'Odabrano mjesto ne postoji';
      end if;
    else
      select array_agg(id order by position) into v_units
      from (
        select u.id, u.position
        from public.units u
        where u.item_type_id = t.id and u.is_active
          and not exists (
            select 1 from public.bookings bk
            where bk.unit_id = u.id and bk.status in ('reserved', 'sold') and bk.period && v_range
          )
        order by u.position
        limit p_quantity
        for update skip locked
      ) free;
      if coalesce(cardinality(v_units), 0) < p_quantity then
        raise exception 'Nema dovoljno slobodnih mjesta za %', to_char(v_day, 'DD.MM.');
      end if;
    end if;

    begin
      foreach v_unit in array v_units loop
        insert into public.bookings (unit_id, service_date, slot_id, status, source,
                                     customer_name, customer_phone, customer_email, note,
                                     group_id, public_token, created_by)
        values (v_unit, v_day, p_slot_id, 'reserved', 'tourist_app',
                trim(p_customer_name), nullif(trim(coalesce(p_customer_phone, '')), ''), v_email, v_note,
                v_group, v_token, null)
        returning hold_until into v_hold;
        v_first_hold := coalesce(v_first_hold, v_hold);
      end loop;
    exception when exclusion_violation then
      raise exception 'Odabrano mjesto je upravo zauzeto za %, odaberite drugo', to_char(v_day, 'DD.MM.');
    end;
    v_all_units := v_all_units || v_units;
  end loop;

  select array_agg(distinct u.label) into v_labels
  from public.units u where u.id = any (v_all_units);

  return query select v_group, v_token, v_labels, v_first_hold, biz.reservation_note;
end;
$$;

revoke execute on function public.request_reservation(uuid, date, text, text, boolean, uuid[], integer, uuid, text, text, date[]) from public;
grant execute on function public.request_reservation(uuid, date, text, text, boolean, uuid[], integer, uuid, text, text, date[]) to anon, authenticated;

-- Moja rezervacija: svi dani rezervacije i svako mjesto jednom.
drop function public.reservation_by_token(text);

create function public.reservation_by_token(p_token text)
returns table (
  status public.booking_status,
  service_date date,
  unit_labels text[],
  item_type_name text,
  slot_name text,
  hold_until timestamptz,
  business_name text,
  business_address text,
  business_place text,
  business_phone text,
  lat double precision,
  lng double precision,
  can_cancel boolean,
  service_dates date[]
)
language sql stable security definer
set search_path = ''
as $$
  select
    -- Ako je barem jedno mjesto još aktivno, grupa je aktivna.
    (array_agg(bk.status order by case bk.status when 'sold' then 0 when 'reserved' then 1 when 'expired' then 2 else 3 end))[1],
    min(bk.service_date),
    array(select distinct x from unnest(array_agg(u.label)) x order by x),
    min(t.name),
    min(s.name),
    min(bk.hold_until),
    min(b.name), min(b.address), min(b.place), min(b.phone),
    extensions.st_y(min(b.location::extensions.geometry)),
    extensions.st_x(min(b.location::extensions.geometry)),
    bool_or(bk.status = 'reserved' and (bk.hold_until is null or bk.hold_until > now())),
    array(select distinct d from unnest(array_agg(bk.service_date)) d order by d)
  from public.bookings bk
  join public.units u on u.id = bk.unit_id
  join public.item_types t on t.id = u.item_type_id
  join public.businesses b on b.id = bk.business_id
  left join public.item_type_slots s on s.id = bk.slot_id
  where p_token is not null and length(p_token) >= 32 and bk.public_token = p_token
  having count(*) > 0;
$$;

revoke execute on function public.reservation_by_token(text) from public;
grant execute on function public.reservation_by_token(text) to anon, authenticated;
