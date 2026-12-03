-- Bilješke 3. 12. 2026.:
-- 1. Cabane nemaju pola dana. Uz "dan", "sat" i "termin" cijena može imati vlastiti opis
--    trajanja, npr. "dan, do zalaska sunca" ili "3 sata".
-- 2. Vlasnik ili voditelj kod prodaje može upisati drugu cijenu, npr. popust za tjedan dana.

-- ===========================================================================
-- 1. Vlastiti opis trajanja cijene
-- ===========================================================================

alter table public.item_types
  add column price_label text
    check (price_label is null or length(trim(price_label)) between 1 and 40);

comment on column public.item_types.price_label is
  'Vlastiti opis za što vrijedi cijena (npr. "dan, do zalaska sunca"). null = prema price_unit.';

CREATE OR REPLACE FUNCTION public.copy_item_types(p_from uuid, p_to uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t public.item_types;
  v_new uuid;
  n integer := 0;
begin
  if not public.is_business_manager(p_from) or not public.is_business_manager(p_to) then
    raise exception 'Kopirati možeš samo između svojih poslovnica' using errcode = '42501';
  end if;
  if p_from = p_to then
    raise exception 'Odaberi drugu poslovnicu';
  end if;
  for t in
    select * from public.item_types where business_id = p_from and archived_at is null
    order by sort_order, created_at
  loop
    insert into public.item_types (
      business_id, name, label_style, label_prefix, price_cents, price_unit, price_label, reservable,
      sort_order, template_key, description, assignment_mode, default_duration_min,
      reservation_hold_until, booking_opens_days_before, booking_opens_at, booking_closes_at,
      tracking, capacity
    ) values (
      p_to, t.name, t.label_style, t.label_prefix, t.price_cents, t.price_unit, t.price_label, t.reservable,
      t.sort_order, t.template_key, t.description, t.assignment_mode, t.default_duration_min,
      t.reservation_hold_until, t.booking_opens_days_before, t.booking_opens_at, t.booking_closes_at,
      t.tracking, t.capacity
    ) returning id into v_new;

    insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at,
                                        price_cents, reservable, sort_order)
    select v_new, p_to, s.name, s.starts_at, s.ends_at, s.price_cents, s.reservable, s.sort_order
    from public.item_type_slots s
    where s.item_type_id = t.id and s.archived_at is null;

    insert into public.units (item_type_id, business_id, position, label)
    select v_new, p_to, u.position, u.label
    from public.units u
    where u.item_type_id = t.id and u.is_active;

    n := n + 1;
  end loop;
  return n;
end;
$function$

;

-- Demo: cabane bez polovica dana, cijena "dan, do zalaska sunca".
CREATE OR REPLACE FUNCTION public.create_demo_business()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_biz uuid := gen_random_uuid();
  v_today date := (now() at time zone 'Europe/Zagreb')::date;
  v_year integer := extract(year from v_today)::int - case when extract(month from v_today) >= 10 then 0 else 1 end;
  v_from date := make_date(v_year, 5, 15);
  v_to date := make_date(v_year, 9, 30);
  t_lez uuid := gen_random_uuid();
  t_kom uuid := gen_random_uuid();
  t_cab uuid := gen_random_uuid();
  t_ped uuid := gen_random_uuid();
  t_jet uuid := gen_random_uuid();
begin
  if v_user is null then
    raise exception 'Prijavite se ili pokrenite demo' using errcode = '42501';
  end if;

  -- Jedan demo po korisniku.
  select b.id into v_biz from public.businesses b where b.owner_id = v_user and b.is_demo limit 1;
  if found then
    return v_biz;
  end if;
  v_biz := gen_random_uuid();

  perform setseed(0.42);

  insert into public.businesses (id, owner_id, name, category, place, address, location, is_demo,
                                 reservations_enabled, reservation_hold_until, reservation_note,
                                 season_start, season_end, phone)
  values (v_biz, v_user, 'Plaža Lito (demo)', 'beach', 'Zaborić', 'Glavna plaža',
          'SRID=4326;POINT(15.9411 43.6457)', true,
          true, '11:00', 'Plaćanje na licu mjesta.',
          make_date(v_year + 1, 5, 15), make_date(v_year + 1, 9, 30), '+385 91 000 0000');

  insert into public.item_types (id, business_id, name, template_key, label_style, label_prefix, price_cents,
                                 price_unit, reservable, assignment_mode, default_duration_min, sort_order,
                                 booking_opens_days_before, booking_opens_at, booking_closes_at)
  values
    (t_lez, v_biz, 'Ležaljke', 'lounger', 'number', 'L', 1500, 'day', false, 'auto', null, 1, null, null, null),
    (t_kom, v_biz, 'Kompleti', 'set', 'number', 'K', 3500, 'day', true, 'auto', null, 2, null, null, null),
    (t_cab, v_biz, 'Cabane', 'cabana', 'letter', '', 9000, 'day', true, 'guest_choice', null, 3, 1, '12:00', '08:00'),
    (t_ped, v_biz, 'Pedaline', 'pedalo', 'number', 'P', 1500, 'hour', false, 'auto', 60, 4, null, null, null),
    (t_jet, v_biz, 'Jet ski', 'jet_ski', 'number', 'J', 6000, 'session', false, 'auto', 30, 5, null, null, null);

  update public.item_types set price_label = 'dan, do zalaska sunca' where id = t_cab;

  perform public.add_units(t_lez, 30);
  perform public.add_units(t_kom, 12);
  perform public.add_units(t_cab, 6);
  perform public.add_units(t_ped, 4);
  perform public.add_units(t_jet, 2);

  -- Prošla sezona: dnevni najam. Popunjenost raste prema kolovozu i vikendom,
  -- prvi red (manji redni broj) prodaje se prvi.
  insert into public.bookings (unit_id, service_date, slot_id, status, source, payment_method, price_cents,
                               checked_in_at, released_at, created_by)
  select u.id, d.day,
    null::uuid,
    'sold',
    case when r.x < 0.12 and u.item_type_id in (t_kom, t_cab) then 'tourist_app'
         when r.x < 0.18 then 'phone' else 'walk_in' end::public.booking_source,
    case when r.y < 0.55 then 'card' else 'cash' end::public.payment_method,
    case when u.item_type_id = t_cab and r.z < 0.1 then 8000 else null end,
    (d.day + time '08:30' + make_interval(mins => (r.z * 210)::int)) at time zone 'Europe/Zagreb',
    case when u.item_type_id <> t_cab
         then (d.day + time '15:00' + make_interval(mins => (r.y * 240)::int)) at time zone 'Europe/Zagreb' end,
    v_user
  from generate_series(v_from, v_to, interval '1 day') g(day_ts)
  cross join lateral (select g.day_ts::date as day) d
  cross join lateral (
    select
      (case extract(month from d.day)::int when 5 then 0.35 when 6 then 0.65 when 7 then 0.9 when 8 then 0.97 else 0.5 end)
      * (case when extract(isodow from d.day) >= 6 then 1.1 else 1 end) as f
  ) season
  join public.units u on u.item_type_id in (t_lez, t_kom, t_cab)
  -- u.position i d.day u izrazu tjeraju novi slučajni broj za svaki redak
  cross join lateral (select random() + 0 * u.position + 0 * extract(day from d.day) as x,
                             random() + 0 * u.position as y, random() + 0 * u.position as z) r
  where random() < season.f * (1.15 - u.position::numeric / 80);

  -- Nedolasci: rezervacije koje su istekle.
  insert into public.bookings (unit_id, service_date, status, source, customer_name, created_by, hold_until)
  select u.id, d::date, 'expired', 'tourist_app', null, null,
         (d::date + time '11:00') at time zone 'Europe/Zagreb'
  from generate_series(v_from, v_to, interval '3 day') d
  join public.units u on u.item_type_id = t_kom
  where random() < 0.15
    and not exists (select 1 from public.bookings b where b.unit_id = u.id and b.service_date = d::date);

  -- Satni najam: nekoliko izdavanja dnevno po jedinici.
  insert into public.bookings (unit_id, service_date, starts_at, ends_at, status, source, payment_method,
                               checked_in_at, created_by)
  select u.id, d::date,
    (d::date + make_time(9 + h, 0, 0)) at time zone 'Europe/Zagreb',
    (d::date + make_time(9 + h, case when u.item_type_id = t_jet then 30 else 59 end, 0)) at time zone 'Europe/Zagreb',
    'sold', 'walk_in',
    case when random() < 0.5 then 'card' else 'cash' end::public.payment_method,
    (d::date + make_time(9 + h, 0, 0)) at time zone 'Europe/Zagreb',
    v_user
  from generate_series(v_from, v_to, interval '1 day') d
  cross join generate_series(0, 9) h
  join public.units u on u.item_type_id in (t_ped, t_jet)
  where random() < (case extract(month from d)::int when 7 then 0.55 when 8 then 0.6 else 0.3 end)
                   * (case when h between 2 and 6 then 1.2 else 0.6 end);

  -- Danas: dio mjesta prodan, nekoliko rezervacija s rokom.
  insert into public.bookings (unit_id, service_date, slot_id, status, source, payment_method, created_by)
  select u.id, v_today, null::uuid, 'sold', 'walk_in',
         case when u.position % 3 = 0 then 'card' else 'cash' end::public.payment_method, v_user
  from public.units u
  where (u.item_type_id = t_lez and u.position <= 17)
     or (u.item_type_id = t_kom and u.position <= 6)
     or (u.item_type_id = t_cab and u.position in (1, 2, 4));

  insert into public.bookings (unit_id, service_date, slot_id, status, source, customer_name, customer_phone, created_by, hold_until)
  select u.id, v_today, null::uuid, 'reserved', 'tourist_app',
         case u.position when 3 then 'Ana K.' when 5 then 'Marco B.' else 'Lena S.' end,
         '+385 91 111 2222', null,
         now() + interval '2 hours'
  from public.units u
  where (u.item_type_id = t_cab and u.position in (3, 5))
     or (u.item_type_id = t_kom and u.position = 9);

  return v_biz;
end;
$function$

;

-- Postojeći demo objekti dobivaju isto.
update public.item_type_slots s set archived_at = now()
from public.item_types t
join public.businesses b on b.id = t.business_id
where s.item_type_id = t.id and t.template_key = 'cabana' and b.is_demo and s.archived_at is null;

update public.item_types t set price_label = 'dan, do zalaska sunca'
from public.businesses b
where b.id = t.business_id and t.template_key = 'cabana' and b.is_demo and t.price_label is null;

-- ===========================================================================
-- 2. Druga cijena kod prodaje
-- ===========================================================================

-- p_total_cents: ukupna cijena prodaje (svi predmeti i svi dani), npr. tjedan s popustom.
-- Raspoređuje se na zapise jednako, a ostatak u centima ide prvima.
drop function public.record_sale(uuid[], public.payment_method, date, uuid, integer, integer, integer, text);

create function public.record_sale(
  p_unit_ids uuid[],
  p_payment_method public.payment_method,
  p_date date default null,
  p_slot_id uuid default null,
  p_days integer default 1,
  p_duration_min integer default null,
  p_price_cents integer default null,
  p_note text default null,
  p_total_cents integer default null
) returns table (booking_id uuid, unit_id uuid, service_date date, group_id uuid)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Europe/Zagreb')::date;
  v_date date := coalesce(p_date, v_today);
  v_group uuid := gen_random_uuid();
  v_unit uuid;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_range tstzrange;
  v_n integer;
  v_k integer := 0;
  v_price integer := p_price_cents;
  b public.bookings;
begin
  if p_unit_ids is null or cardinality(p_unit_ids) = 0 then
    raise exception 'Odaberite barem jednu jedinicu';
  end if;
  if p_days is null or p_days < 1 or p_days > 120 then
    raise exception 'Broj dana mora biti između 1 i 120';
  end if;
  if p_duration_min is not null and (p_duration_min < 5 or p_duration_min > 1440) then
    raise exception 'Trajanje mora biti između 5 i 1440 minuta';
  end if;
  if p_duration_min is not null and (v_date <> v_today or p_days <> 1) then
    raise exception 'Satni najam bilježi se samo za danas';
  end if;
  if p_total_cents is not null then
    if p_total_cents < 0 or p_total_cents > 10000000 then
      raise exception 'Neispravna cijena';
    end if;
    if not exists (select 1 from public.units u
                   where u.id = p_unit_ids[1] and public.is_business_manager(u.business_id)) then
      raise exception 'Cijenu može promijeniti samo vlasnik ili voditelj' using errcode = '42501';
    end if;
  end if;
  v_n := cardinality(p_unit_ids) * p_days;

  foreach v_unit in array p_unit_ids loop
    for i in 0 .. p_days - 1 loop
      v_day := v_date + i;
      v_start := null;
      v_end := null;
      if p_duration_min is not null then
        v_start := now();
        v_end := now() + make_interval(mins => p_duration_min);
      elsif v_day = v_today then
        v_range := case
          when p_slot_id is not null then public.slot_range(p_slot_id, v_day)
          else tstzrange(public.local_midnight(v_day), public.local_midnight(v_day + 1), '[)')
        end;
        if now() >= upper(v_range) then
          raise exception 'Taj dio dana je već završio';
        end if;
        v_start := greatest(lower(v_range), now());
        v_end := upper(v_range);
      end if;

      if p_total_cents is not null then
        v_price := p_total_cents / v_n + case when v_k < p_total_cents % v_n then 1 else 0 end;
        v_k := v_k + 1;
      end if;

      insert into public.bookings (unit_id, service_date, slot_id, starts_at, ends_at, status, source,
                                   payment_method, price_cents, note, group_id)
      values (v_unit, v_day, p_slot_id, v_start, v_end, 'sold', 'walk_in',
              p_payment_method, v_price, p_note, v_group)
      returning id, unit_id, service_date, group_id into b.id, b.unit_id, b.service_date, b.group_id;

      return query select b.id, b.unit_id, b.service_date, b.group_id;
    end loop;
  end loop;
end;
$$;

revoke execute on function public.record_sale(uuid[], public.payment_method, date, uuid, integer, integer, integer, text, integer) from public, anon;
grant execute on function public.record_sale(uuid[], public.payment_method, date, uuid, integer, integer, integer, text, integer) to authenticated;

-- Naknadna promjena cijene cijele prodaje ili rezervacije (svi predmeti i dani iste grupe).
create function public.set_group_price(p_booking_id uuid, p_total_cents integer) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.bookings;
  v_n integer;
  v_k integer := 0;
  r record;
begin
  select * into v from public.bookings where id = p_booking_id;
  if not found or not public.is_business_manager(v.business_id) then
    raise exception 'Cijenu može promijeniti samo vlasnik ili voditelj' using errcode = '42501';
  end if;
  if p_total_cents is null or p_total_cents < 0 or p_total_cents > 10000000 then
    raise exception 'Neispravna cijena';
  end if;
  select count(*) into v_n from public.bookings
  where (group_id = v.group_id or id = v.id) and status <> 'cancelled';
  for r in
    select id from public.bookings
    where (group_id = v.group_id or id = v.id) and status <> 'cancelled'
    order by service_date, unit_id, id
  loop
    update public.bookings
    set price_cents = p_total_cents / v_n + case when v_k < p_total_cents % v_n then 1 else 0 end
    where id = r.id;
    v_k := v_k + 1;
  end loop;
end;
$$;

revoke execute on function public.set_group_price(uuid, integer) from public, anon;
grant execute on function public.set_group_price(uuid, integer) to authenticated;
