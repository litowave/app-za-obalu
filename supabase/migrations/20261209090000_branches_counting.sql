-- Poslovnice, paketi i bilježenje prometa brojanjem (odluka 28. 11. 2026.).
--
-- Jedan račun može imati više poslovnica: svaka je zaseban objekt (businesses) sa svojom
-- lokacijom, predmetima, djelatnicima, blagajnom i izvještajima. Za to baza ne treba ništa
-- novo, vlasnik samo doda još jedan objekt.
--
-- Paket se bira po poslovnici:
--   map       Karta, besplatno: lokacija, opis i QR. Bez gužve.
--   counter   Promet: bilježi se samo broj prodanih ulaznica ili usluga (aquapark, masaža),
--             iz toga blagajna, izvještaj i gužva prema kapacitetu.
--   notebook  Bilježnica: mreža predmeta po komadu, rezervacije.
-- Plaćanje se još ne gradi; "plaćeno do" (subscription_until) postavlja administrator.
-- Na karti je objekt čim ga administrator odobri, bez obzira na paket.

-- ===========================================================================
-- 1. Paket
-- ===========================================================================

create type public.business_plan as enum ('map', 'counter', 'notebook');

alter table public.businesses
  add column plan public.business_plan not null default 'notebook';

-- Karta je besplatna: dovoljno je da je objekt objavljen i odobren.
create or replace function public.business_is_listed(
  p_is_published boolean, p_approved_at timestamptz, p_is_demo boolean, p_subscription_until date
) returns boolean
language sql stable parallel safe
set search_path = ''
as $$
  select p_is_published and p_approved_at is not null and not p_is_demo;
$$;

-- ===========================================================================
-- 2. Predmeti koji se samo broje
-- ===========================================================================

create type public.item_tracking as enum ('units', 'count');

alter table public.item_types
  add column tracking public.item_tracking not null default 'units',
  -- Koliko gostiju stane (aquapark 800). Iz toga se računa gužva. null = gužva se ne računa.
  add column capacity integer check (capacity between 1 and 100000),
  add constraint item_types_count_not_reservable check (tracking = 'units' or not reservable);

comment on column public.item_types.default_duration_min is
  'Satni najam: trajanje izdavanja. Brojanje: koliko gost obično ostaje (null = do kraja dana).';

-- Vrsta koja se broji nema pojedinačne komade.
create function public.units_require_unit_tracking() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.item_types where id = new.item_type_id and tracking = 'count') then
    raise exception 'Ova vrsta se samo broji i nema pojedinačne komade';
  end if;
  return new;
end;
$$;

create trigger units_require_unit_tracking before insert on public.units
  for each row execute function public.units_require_unit_tracking();

-- Vrsta s komadima ne može postati vrsta koja se broji (i obrnuto), jer bi povijest izgubila smisao.
create function public.item_types_tracking_fixed() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tracking is distinct from old.tracking then
    raise exception 'Način bilježenja se ne mijenja; dodaj novu vrstu predmeta';
  end if;
  return new;
end;
$$;

create trigger item_types_tracking_fixed before update on public.item_types
  for each row execute function public.item_types_tracking_fixed();

-- ===========================================================================
-- 3. Prodaja brojanjem
-- ===========================================================================

create table public.counter_sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  item_type_id uuid not null references public.item_types (id) on delete cascade,
  quantity smallint not null check (quantity between 1 and 500),
  -- Ukupno za sve komade, po cjeniku u trenutku prodaje.
  price_cents integer not null check (price_cents >= 0),
  payment_method public.payment_method not null,
  paid_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null
);

create index counter_sales_business_paid_idx on public.counter_sales (business_id, paid_at);

alter table public.counter_sales enable row level security;

-- Vlasnik vidi sve, djelatnik samo današnje (kao i promet radnog dana). Upis ide kroz funkcije.
create policy counter_sales_select on public.counter_sales
  for select to authenticated
  using (
    public.is_business_owner(business_id)
    or (public.is_business_member(business_id)
        and paid_at >= public.local_midnight((now() at time zone 'Europe/Zagreb')::date))
  );

grant select on public.counter_sales to authenticated;

-- Prodaja: p_id šalje aplikacija, pa ponovno slanje iz reda čekanja (bez signala) ne upiše
-- istu prodaju dvaput.
create function public.record_count_sale(
  p_item_type_id uuid,
  p_quantity integer,
  p_payment_method public.payment_method,
  p_id uuid default null
) returns public.counter_sales
language plpgsql security definer
set search_path = ''
as $$
declare
  t public.item_types;
  v public.counter_sales;
begin
  select * into t from public.item_types where id = p_item_type_id;
  if not found or not public.is_business_member(t.business_id) then
    raise exception 'Nisi član ovog objekta' using errcode = '42501';
  end if;
  if t.tracking <> 'count' then
    raise exception 'Ova vrsta se bilježi po komadu';
  end if;
  if t.archived_at is not null then
    raise exception 'Ova vrsta je uklonjena';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 500 then
    raise exception 'Broj mora biti između 1 i 500';
  end if;
  if p_payment_method is null then
    raise exception 'Odaberi gotovinu ili karticu';
  end if;

  if p_id is not null then
    select * into v from public.counter_sales where id = p_id;
    if found then
      if v.business_id <> t.business_id then
        raise exception 'Nisi član ovog objekta' using errcode = '42501';
      end if;
      return v;
    end if;
  end if;

  insert into public.counter_sales (id, business_id, item_type_id, quantity, price_cents, payment_method)
  values (coalesce(p_id, gen_random_uuid()), t.business_id, t.id, p_quantity,
          coalesce(t.price_cents, 0) * p_quantity, p_payment_method)
  returning * into v;
  return v;
end;
$$;

revoke execute on function public.record_count_sale(uuid, integer, public.payment_method, uuid) from public, anon;
grant execute on function public.record_count_sale(uuid, integer, public.payment_method, uuid) to authenticated;

-- Poništavanje: djelatnik samo današnje, vlasnik i ranije.
create function public.cancel_count_sale(p_id uuid) returns public.counter_sales
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.counter_sales;
begin
  select * into v from public.counter_sales where id = p_id;
  if not found or not public.is_business_member(v.business_id) then
    raise exception 'Prodaja ne postoji' using errcode = '42501';
  end if;
  if not public.is_business_owner(v.business_id)
     and v.paid_at < public.local_midnight((now() at time zone 'Europe/Zagreb')::date) then
    raise exception 'Djelatnik poništava samo današnju prodaju' using errcode = '42501';
  end if;
  if v.cancelled_at is null then
    update public.counter_sales set cancelled_at = now(), cancelled_by = auth.uid()
    where id = p_id returning * into v;
  end if;
  return v;
end;
$$;

revoke execute on function public.cancel_count_sale(uuid) from public, anon;
grant execute on function public.cancel_count_sale(uuid) to authenticated;

-- ===========================================================================
-- 4. Radni dan: promet uključuje i brojanje
-- ===========================================================================

create or replace function public.workday_totals(p_business_id uuid, p_date date default null)
returns table (
  item_type_id uuid,
  item_type_name text,
  payment_method public.payment_method,
  sales integer,
  amount_cents bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_date date := coalesce(p_date, (now() at time zone 'Europe/Zagreb')::date);
begin
  if not public.can_see_workday(p_business_id, v_date) then
    raise exception 'Djelatnik vidi samo današnji promet' using errcode = '42501';
  end if;
  return query
  with lines as (
    select u.item_type_id as type_id, b.payment_method as pm, 1 as qty, b.price_cents::bigint as amount
    from public.bookings b
    join public.units u on u.id = b.unit_id
    where b.business_id = p_business_id
      and b.status = 'sold'
      and b.paid_at >= public.local_midnight(v_date)
      and b.paid_at < public.local_midnight(v_date + 1)
    union all
    select c.item_type_id, c.payment_method, c.quantity::int, c.price_cents::bigint
    from public.counter_sales c
    where c.business_id = p_business_id
      and c.cancelled_at is null
      and c.paid_at >= public.local_midnight(v_date)
      and c.paid_at < public.local_midnight(v_date + 1)
  )
  select t.id, t.name, l.pm, sum(l.qty)::integer, coalesce(sum(l.amount), 0)::bigint
  from lines l
  join public.item_types t on t.id = l.type_id
  group by t.id, t.name, t.sort_order, l.pm
  order by t.sort_order, t.name, l.pm;
end;
$$;

-- ===========================================================================
-- 5. Gužva: brojanje prema kapacitetu
-- ===========================================================================

-- Koliko je gostiju vrsta koja se broji imala u trenutku p_at: prodano unutar trajanja posjeta
-- (ili od ponoći, ako gost ostaje do kraja dana), najviše koliko stane.
create function public.counted_present(p_item_type_id uuid, p_at timestamptz) returns integer
language sql stable
set search_path = ''
as $$
  select least(t.capacity, coalesce((
    select sum(c.quantity)::int
    from public.counter_sales c
    where c.item_type_id = t.id
      and c.cancelled_at is null
      and c.paid_at <= p_at
      and c.paid_at > case
        when t.default_duration_min is null
          then public.local_midnight((p_at at time zone 'Europe/Zagreb')::date)
        else p_at - make_interval(mins => t.default_duration_min)
      end
  ), 0))
  from public.item_types t
  where t.id = p_item_type_id;
$$;

create or replace function public.business_crowd_level(p_business_id uuid) returns public.crowd_level
language sql stable security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Europe/Zagreb')::date as d),
  biz as (select plan from public.businesses where id = p_business_id),
  marked as (
    select exists (
      select 1 from public.bookings bk, today
      where bk.business_id = p_business_id and bk.service_date = today.d
        and (bk.created_by is not null or bk.checked_in_at is not null)
    ) or exists (
      select 1 from public.counter_sales c, today
      where c.business_id = p_business_id and c.cancelled_at is null
        and c.paid_at >= public.local_midnight(today.d)
    ) as yes
  ),
  counted as (
    select coalesce(sum(t.capacity), 0)::int as total,
           coalesce(sum(public.counted_present(t.id, now())), 0)::int as occupied
    from public.item_types t
    where t.business_id = p_business_id and t.tracking = 'count'
      and t.archived_at is null and t.capacity is not null
  ),
  totals as (
    select
      (select count(*)::int from public.units u
         join public.item_types t on t.id = u.item_type_id
        where u.business_id = p_business_id and u.is_active and t.archived_at is null)
        + counted.total as total,
      (select count(distinct bk.unit_id)::int from public.bookings bk
        where bk.business_id = p_business_id
          and bk.period @> now()
          and public.is_active_booking(bk))
        + counted.occupied as occupied
    from counted
  )
  select case when biz.plan = 'map' or not marked.yes then 'no_data'::public.crowd_level
              else public.crowd_level_for(totals.occupied, totals.total) end
  from marked, totals, biz;
$$;

create or replace function public.occupancy_by_hour(p_business_id uuid, p_from date, p_to date)
returns table (day date, hour smallint, occupied integer, total integer)
language sql stable
set search_path = ''
as $$
  with counted_types as (
    select t.id, t.capacity
    from public.item_types t
    where t.business_id = p_business_id and t.tracking = 'count'
      and t.archived_at is null and t.capacity is not null
  ),
  total as (
    select (select count(*)::int
              from public.units u join public.item_types t on t.id = u.item_type_id
             where u.business_id = p_business_id and u.is_active and t.archived_at is null)
         + (select coalesce(sum(capacity), 0)::int from counted_types) as n
  ),
  slots as (
    select d::date as day, h::smallint as hour,
           (d::date + make_time(h, 30, 0)) at time zone 'Europe/Zagreb' as at
    from generate_series(p_from, p_to, interval '1 day') d, generate_series(0, 23) h
  )
  select s.day, s.hour,
    (select count(distinct bk.unit_id)::int
       from public.bookings bk
      where bk.business_id = p_business_id
        and bk.service_date between s.day - 1 and s.day
        and bk.status = 'sold'
        and bk.checked_in_at <= s.at
        and coalesce(bk.released_at, bk.ends_at) > s.at)
    + (select coalesce(sum(public.counted_present(ct.id, s.at)), 0)::int from counted_types ct),
    total.n
  from slots s, total
  order by 1, 2;
$$;

create or replace function public.refresh_popular_times() returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Zagreb')::date;
  v_business uuid;
  n integer := 0;
begin
  delete from public.popular_times;
  for v_business in
    select business_id from public.bookings
    where service_date between v_today - 28 and v_today - 1 and status = 'sold'
    union
    select business_id from public.counter_sales
    where cancelled_at is null
      and paid_at >= public.local_midnight(v_today - 28) and paid_at < public.local_midnight(v_today)
  loop
    insert into public.popular_times (business_id, dow, hour, avg_occupancy, sample_days, weeks_with_data)
    select v_business, extract(dow from o.day)::smallint, o.hour,
           avg(o.occupied::real / nullif(o.total, 0)),
           count(*)::smallint,
           count(distinct date_trunc('week', o.day))::smallint
    from public.occupancy_by_hour(v_business, v_today - 28, v_today - 1) o
    -- Samo dani kad je objekt radio i bilježio.
    where exists (
      select 1 from public.bookings bk
      where bk.business_id = v_business and bk.service_date = o.day and bk.status = 'sold'
    ) or exists (
      select 1 from public.counter_sales c
      where c.business_id = v_business and c.cancelled_at is null
        and c.paid_at >= public.local_midnight(o.day) and c.paid_at < public.local_midnight(o.day + 1)
    )
    group by 2, 3;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.refresh_popular_times() from public, anon, authenticated;

-- ===========================================================================
-- 6. Nova poslovnica s istim predmetima
-- ===========================================================================

-- Kopira vrste predmeta, dijelove dana i komade (s oznakama) iz jedne poslovnice u drugu.
-- Oba objekta moraju biti vlasnikova. Vraća broj kopiranih vrsta.
create function public.copy_item_types(p_from uuid, p_to uuid) returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  t public.item_types;
  v_new uuid;
  n integer := 0;
begin
  if not public.is_business_owner(p_from) or not public.is_business_owner(p_to) then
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
$$;

revoke execute on function public.copy_item_types(uuid, uuid) from public, anon;
grant execute on function public.copy_item_types(uuid, uuid) to authenticated;

-- ===========================================================================
-- 7. Izvještaji uključuju brojanje (dan prodaje = dan plaćanja po hrvatskom vremenu)
-- ===========================================================================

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
  where public.is_business_owner(bk.business_id)
  union all
  select c.business_id, c.item_type_id, (c.paid_at at time zone 'Europe/Zagreb')::date,
         c.quantity, 0, 0, c.quantity, 0, 0,
         c.price_cents,
         case when c.payment_method = 'cash' then c.price_cents else 0 end,
         case when c.payment_method = 'card' then c.price_cents else 0 end
  from public.counter_sales c
  where c.cancelled_at is null and public.is_business_owner(c.business_id)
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
  where public.is_business_owner(bk.business_id)
  union all
  select c.business_id, (c.paid_at at time zone 'Europe/Zagreb')::date, 'sold'::public.booking_status,
         'walk_in'::public.booking_source, c.payment_method, c.price_cents, c.quantity::int
  from public.counter_sales c
  where c.cancelled_at is null and public.is_business_owner(c.business_id)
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
