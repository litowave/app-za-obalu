-- Cabane: Cijeli dan, PD1 i PD2 te prodaja nakon zalaska sunca.
--
-- 1. Svaka vrsta iz predloška "Cabane" dobiva tri dijela dana: Cijeli dan (8:00 do zalaska),
--    PD1 (8:00 do 13:00) i PD2 (13:00 do zalaska). Cijena je cijena vrste dok je vlasnik ne
--    promijeni. Postojećim cabanama koje imaju manje od dva dijela dana dodaju se oni koji nedostaju.
-- 2. Prodaja dijela dana koji traje do zalaska više se ne odbija nakon zalaska: tada vrijedi
--    do kraja dana. Dio dana s fiksnim krajem (npr. PD1 do 13:00) i dalje se ne može prodati
--    kad je završio.

create function public.add_cabana_slots(p_item_type_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at, sort_order)
  select t.id, t.business_id, s.name, s.starts_at, s.ends_at, s.sort_order
  from public.item_types t
  cross join (values
    ('Cijeli dan', time '08:00', null::time, 0),
    ('PD1', time '08:00', time '13:00', 1),
    ('PD2', time '13:00', null::time, 2)
  ) as s(name, starts_at, ends_at, sort_order)
  where t.id = p_item_type_id
    and not exists (
      select 1 from public.item_type_slots x
      where x.item_type_id = t.id and x.archived_at is null and lower(x.name) = lower(s.name)
    );
$$;

revoke execute on function public.add_cabana_slots(uuid) from public, anon, authenticated;

create function public.item_types_cabana_slots() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.template_key = 'cabana' and new.tracking = 'units' then
    perform public.add_cabana_slots(new.id);
  end if;
  return null;
end;
$$;

create trigger item_types_cabana_slots after insert on public.item_types
  for each row execute function public.item_types_cabana_slots();

-- Postojeće cabane s manje od dva aktivna dijela dana.
select public.add_cabana_slots(t.id)
from public.item_types t
where t.template_key = 'cabana'
  and t.tracking = 'units'
  and t.archived_at is null
  and (select count(*) from public.item_type_slots s
       where s.item_type_id = t.id and s.archived_at is null) < 2;

create or replace function public.record_sale(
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
          -- Do zalaska: nakon zalaska prodaja vrijedi do kraja dana.
          if p_slot_id is not null and exists (
            select 1 from public.item_type_slots s where s.id = p_slot_id and s.ends_at is null
          ) and now() < public.local_midnight(v_day + 1) then
            v_range := tstzrange(lower(v_range), public.local_midnight(v_day + 1), '[)');
          else
            raise exception 'Taj dio dana je već završio';
          end if;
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
