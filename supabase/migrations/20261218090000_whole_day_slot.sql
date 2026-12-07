-- Cijeli dan uvijek postoji uz dijelove dana.
--
-- Predmet koji ima dijelove dana (npr. PD1 i PD2) mora imati i "Cijeli dan", od najranijeg
-- početka do zalaska. Prije su ga dobivale samo cabane iz predloška s manje od dva dijela
-- dana, pa je predmet sa samo PD1 i PD2 ostao bez cijelog dana kod prodaje i rezervacije.
-- Kopiranje predmeta u novu poslovnicu više ne udvostručuje dijelove dana.

create function public.ensure_whole_day_slot(p_item_type_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at,
                                      reservable, sort_order)
  select t.id, t.business_id, 'Cijeli dan', a.first_start, null, a.any_reservable, a.first_sort - 1
  from public.item_types t
  cross join lateral (
    select min(s.starts_at) as first_start, min(s.sort_order) as first_sort,
           bool_or(s.reservable) as any_reservable, count(*) as n
    from public.item_type_slots s
    where s.item_type_id = t.id and s.archived_at is null
  ) a
  where t.id = p_item_type_id
    and t.archived_at is null
    and a.n > 0
    and not exists (
      select 1 from public.item_type_slots x
      where x.item_type_id = t.id and x.archived_at is null
        and x.ends_at is null and x.starts_at <= a.first_start
    )
    and not exists (
      select 1 from public.item_type_slots x
      where x.item_type_id = t.id and x.archived_at is null and lower(x.name) = 'cijeli dan'
    );
$$;

revoke execute on function public.ensure_whole_day_slot(uuid) from public, anon, authenticated;

-- Nakon cijele naredbe, da se pri kopiranju više dijelova odjednom ne doda prerano.
create function public.item_type_slots_whole_day() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type uuid;
begin
  for v_type in select distinct item_type_id from inserted loop
    perform public.ensure_whole_day_slot(v_type);
  end loop;
  return null;
end;
$$;

create trigger item_type_slots_whole_day after insert on public.item_type_slots
  referencing new table as inserted
  for each statement execute function public.item_type_slots_whole_day();

-- Postojeći predmeti s dijelovima dana bez cijelog dana.
select public.ensure_whole_day_slot(t.id)
from public.item_types t
where t.archived_at is null
  and exists (select 1 from public.item_type_slots s
              where s.item_type_id = t.id and s.archived_at is null);

-- Kopiranje: dijelovi dana dolaze iz izvorne poslovnice, a ne i iz predloška.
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

    if exists (select 1 from public.item_type_slots s
               where s.item_type_id = t.id and s.archived_at is null) then
      delete from public.item_type_slots where item_type_id = v_new;
      insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at,
                                          price_cents, reservable, sort_order)
      select v_new, p_to, s.name, s.starts_at, s.ends_at, s.price_cents, s.reservable, s.sort_order
      from public.item_type_slots s
      where s.item_type_id = t.id and s.archived_at is null;
    end if;

    insert into public.units (item_type_id, business_id, position, label)
    select v_new, p_to, u.position, u.label
    from public.units u
    where u.item_type_id = t.id and u.is_active;

    n := n + 1;
  end loop;
  return n;
end;
$function$;
