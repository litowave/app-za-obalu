-- Voditelj (odluka 3. 12. 2026.): vlasnik ga dodjeljuje u Timu. Vidi sve izvještaje, uređuje
-- predmete, cijene, rezervacije i pravila rezervacija te dodaje i miče djelatnike.
-- Ne mijenja profil objekta, lokaciju, podatke o obrtu, paket ni objavu na karti, ne briše
-- objekt, ne predaje ga i ne miče vlasnika ni drugog voditelja.

-- ===========================================================================
-- 1. Provjera uloge
-- ===========================================================================

create function public.is_business_manager(p_business_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members
    where business_id = p_business_id and user_id = auth.uid() and role in ('owner', 'manager')
  );
$$;

-- ===========================================================================
-- 2. Objekt: voditelj mijenja samo pravila rezervacija
-- ===========================================================================

alter policy businesses_update on public.businesses
  using (public.is_business_manager(id))
  with check (public.is_business_manager(id));

create function public.businesses_manager_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Stupci koje smije mijenjati voditelj (lat, lng i updated_at računa baza).
  v_free text[] := array[
    'reservations_enabled', 'reservation_hold_until', 'reservation_note',
    'booking_opens_days_before', 'booking_opens_at', 'booking_closes_at',
    'updated_at', 'lat', 'lng'
  ];
begin
  if current_user not in ('authenticated', 'anon') or public.is_platform_admin()
     or public.is_business_owner(old.id) then
    return new;
  end if;
  if (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free) then
    raise exception 'Voditelj mijenja samo pravila rezervacija. Ostale postavke objekta mijenja vlasnik.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger businesses_manager_guard before update on public.businesses
  for each row execute function public.businesses_manager_guard();

-- ===========================================================================
-- 3. Predmeti, cijene, rezervacije, izvještaji: vlasnik ili voditelj
-- ===========================================================================

alter policy item_types_insert on public.item_types
  with check (public.is_business_manager(business_id));
alter policy item_types_update on public.item_types
  using (public.is_business_manager(business_id)) with check (public.is_business_manager(business_id));
alter policy item_types_delete on public.item_types
  using (public.is_business_manager(business_id));

alter policy units_insert on public.units
  with check (public.is_business_manager(business_id));
alter policy units_update on public.units
  using (public.is_business_manager(business_id)) with check (public.is_business_manager(business_id));

alter policy item_type_slots_insert on public.item_type_slots
  with check (public.is_business_manager(business_id));
alter policy item_type_slots_update on public.item_type_slots
  using (public.is_business_manager(business_id)) with check (public.is_business_manager(business_id));
alter policy item_type_slots_delete on public.item_type_slots
  using (public.is_business_manager(business_id));

alter policy blocked_phones_owner on public.blocked_phones
  using (public.is_business_manager(business_id)) with check (public.is_business_manager(business_id));

alter policy workdays_select on public.workdays
  using (
    public.is_business_manager(business_id)
    or (public.is_business_member(business_id)
        and work_date = (now() at time zone 'Europe/Zagreb')::date)
  );

alter policy counter_sales_select on public.counter_sales
  using (
    public.is_business_manager(business_id)
    or (public.is_business_member(business_id)
        and paid_at >= public.local_midnight((now() at time zone 'Europe/Zagreb')::date))
  );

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
      select hold_until into v_hold from public.effective_booking_rules(v_item_type_id);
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
$function$

;

CREATE OR REPLACE FUNCTION public.set_booking_price(p_booking_id uuid, p_price_cents integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business uuid;
begin
  select business_id into v_business from public.bookings where id = p_booking_id;
  if v_business is null or not public.is_business_manager(v_business) then
    raise exception 'Cijenu može promijeniti samo vlasnik ili voditelj' using errcode = '42501';
  end if;
  if p_price_cents is null or p_price_cents < 0 then
    raise exception 'Neispravna cijena';
  end if;
  update public.bookings set price_cents = p_price_cents where id = p_booking_id;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.block_booking_phone(p_booking_id uuid, p_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business uuid;
  v_phone text;
begin
  select business_id, public.normalize_phone(customer_phone) into v_business, v_phone
  from public.bookings where id = p_booking_id;
  if v_business is null or not public.is_business_manager(v_business) then
    raise exception 'Broj može blokirati samo vlasnik ili voditelj' using errcode = '42501';
  end if;
  if coalesce(length(v_phone), 0) < 8 then
    raise exception 'Uz ovaj zapis nema broja mobitela';
  end if;
  insert into public.blocked_phones (business_id, phone, note)
  values (v_business, v_phone, p_note)
  on conflict (business_id, phone) do update set note = coalesce(excluded.note, public.blocked_phones.note);
  return v_phone;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.can_see_workday(p_business_id uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_business_manager(p_business_id)
      or (public.is_business_member(p_business_id)
          and p_date = (now() at time zone 'Europe/Zagreb')::date);
$function$

;

CREATE OR REPLACE FUNCTION public.cancel_count_sale(p_id uuid)
 RETURNS public.counter_sales
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.counter_sales;
begin
  select * into v from public.counter_sales where id = p_id;
  if not found or not public.is_business_member(v.business_id) then
    raise exception 'Prodaja ne postoji' using errcode = '42501';
  end if;
  if not public.is_business_manager(v.business_id)
     and v.paid_at < public.local_midnight((now() at time zone 'Europe/Zagreb')::date) then
    raise exception 'Djelatnik poništava samo današnju prodaju' using errcode = '42501';
  end if;
  if v.cancelled_at is null then
    update public.counter_sales set cancelled_at = now(), cancelled_by = auth.uid()
    where id = p_id returning * into v;
  end if;
  return v;
end;
$function$

;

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
      business_id, name, label_style, label_prefix, price_cents, price_unit, reservable,
      sort_order, template_key, description, assignment_mode, default_duration_min,
      reservation_hold_until, booking_opens_days_before, booking_opens_at, booking_closes_at,
      tracking, capacity
    ) values (
      p_to, t.name, t.label_style, t.label_prefix, t.price_cents, t.price_unit, t.reservable,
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

create or replace view public.report_daily as
with lines as (
  select bk.business_id, u.item_type_id, bk.service_date as day,
         case when bk.status = 'sold' then 1 else 0 end as sold,
         case when bk.source = 'tourist_app' then 1 else 0 end as app_res,
         case when bk.source = 'phone' then 1 else 0 end as phone_res,
         case when bk.source = 'walk_in' and bk.status = 'sold' then 1 else 0 end as walk_in,
         case when bk.status = 'expired' then 1 else 0 end as expired,
         case when bk.status = 'cancelled' then 1 else 0 end as cancelled,
         case when bk.status = 'sold' then bk.price_cents else 0 end as revenue,
         case when bk.status = 'sold' and bk.payment_method = 'cash' then bk.price_cents else 0 end as cash,
         case when bk.status = 'sold' and bk.payment_method = 'card' then bk.price_cents else 0 end as card
  from public.bookings bk
  join public.units u on u.id = bk.unit_id
  where public.is_business_manager(bk.business_id)
  union all
  select c.business_id, c.item_type_id, (c.paid_at at time zone 'Europe/Zagreb')::date,
         c.quantity, 0, 0, c.quantity, 0, 0,
         c.price_cents,
         case when c.payment_method = 'cash' then c.price_cents else 0 end,
         case when c.payment_method = 'card' then c.price_cents else 0 end
  from public.counter_sales c
  where c.cancelled_at is null and public.is_business_manager(c.business_id)
)
select
  business_id,
  item_type_id,
  day,
  sum(sold)::int as sold_count,
  sum(app_res)::int as app_reservations,
  sum(phone_res)::int as phone_reservations,
  sum(walk_in)::int as walk_in_sales,
  sum(expired)::int as expired_count,
  sum(cancelled)::int as cancelled_count,
  coalesce(sum(revenue), 0)::bigint as revenue_cents,
  coalesce(sum(cash), 0)::bigint as cash_cents,
  coalesce(sum(card), 0)::bigint as card_cents
from lines
group by business_id, item_type_id, day;

create or replace view public.report_season as
with lines as (
  select bk.business_id, bk.service_date as day, bk.status, bk.source, bk.payment_method,
         bk.price_cents, 1 as qty
  from public.bookings bk
  where public.is_business_manager(bk.business_id)
  union all
  select c.business_id, (c.paid_at at time zone 'Europe/Zagreb')::date, 'sold'::public.booking_status,
         'walk_in'::public.booking_source, c.payment_method, c.price_cents, c.quantity::int
  from public.counter_sales c
  where c.cancelled_at is null and public.is_business_manager(c.business_id)
)
select
  business_id,
  extract(year from day)::int as season,
  coalesce(sum(price_cents) filter (where status = 'sold'), 0)::bigint as revenue_cents,
  coalesce(sum(price_cents) filter (where status = 'sold' and payment_method = 'cash'), 0)::bigint as cash_cents,
  coalesce(sum(price_cents) filter (where status = 'sold' and payment_method = 'card'), 0)::bigint as card_cents,
  coalesce(sum(qty) filter (where status = 'sold'), 0)::int as sold_count,
  count(*) filter (where source = 'tourist_app')::int as app_reservations,
  count(*) filter (where status = 'expired')::int as no_shows,
  count(*) filter (where status in ('reserved', 'sold', 'expired') and source <> 'walk_in')::int as reservations_total,
  min(day) filter (where status = 'sold') as first_day,
  max(day) filter (where status = 'sold') as last_day
from lines
group by business_id, extract(year from day);


create or replace view public.booking_amounts as
select bk.id, bk.business_id, bk.group_id, bk.service_date, bk.status, bk.payment_method, bk.price_cents
from public.bookings bk
where public.is_business_manager(bk.business_id);

-- ===========================================================================
-- 4. Tim: vlasnik dodjeljuje ulogu, voditelj upravlja djelatnicima
-- ===========================================================================

-- Vlasnik mijenja ulogu člana između djelatnika i voditelja. Vlasnik se mijenja samo predajom.
alter policy members_update on public.business_members
  using (public.is_business_owner(business_id) and role <> 'owner')
  with check (public.is_business_owner(business_id) and role in ('manager', 'staff'));

-- Vlasnik miče djelatnike i voditelje, voditelj samo djelatnike. Nitko ne miče sebe.
alter policy members_delete on public.business_members
  using (
    user_id <> auth.uid() and role <> 'owner'
    and (public.is_business_owner(business_id)
         or (public.is_business_manager(business_id) and role = 'staff'))
  );

-- Popis tima s imenom i e-mailom (profili su inače vidljivi samo vlasniku profila).
create function public.team_members(p_business_id uuid)
returns table (user_id uuid, role public.member_role, full_name text, email text)
language sql stable security definer
set search_path = ''
as $$
  select m.user_id, m.role, p.full_name, u.email::text
  from public.business_members m
  left join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where m.business_id = p_business_id and public.is_business_manager(p_business_id)
  order by m.role, p.full_name;
$$;

revoke execute on function public.team_members(uuid) from public, anon;
grant execute on function public.team_members(uuid) to authenticated;

drop policy business_invites_owner on public.business_invites;
create policy business_invites_team on public.business_invites
  for all to authenticated
  using (
    public.is_business_owner(business_id)
    or (public.is_business_manager(business_id) and role = 'staff')
  )
  with check (
    (public.is_business_owner(business_id) and role in ('manager', 'staff'))
    or (public.is_business_manager(business_id) and role = 'staff')
  );

-- Nakon prijave: predaje objekata, zatim pozivnice voditeljima i djelatnicima.
-- Postojeći djelatnik pozvan za voditelja postaje voditelj.
create or replace function public.accept_invites() returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text;
  v_inv record;
  n integer := 0;
  m integer;
begin
  select lower(email) into v_email from auth.users
  where id = auth.uid() and not coalesce(is_anonymous, false);
  if v_email is null then
    return 0;
  end if;

  for v_inv in
    select business_id from public.business_invites
    where accepted_at is null and role = 'owner' and lower(email) = v_email
  loop
    perform public.transfer_business(v_inv.business_id, auth.uid());
    n := n + 1;
  end loop;

  insert into public.business_members (business_id, user_id, role)
  select i.business_id, auth.uid(), i.role
  from public.business_invites i
  where i.accepted_at is null and i.role in ('manager', 'staff') and lower(i.email) = v_email
  on conflict (business_id, user_id) do update set role = excluded.role
    where public.business_members.role = 'staff' and excluded.role = 'manager';

  update public.business_invites set accepted_at = now()
  where accepted_at is null and role in ('manager', 'staff') and lower(email) = v_email;
  get diagnostics m = row_count;
  return n + m;
end;
$$;

revoke execute on function public.accept_invites() from public, anon;
