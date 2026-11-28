-- Poslovnice, paketi i bilježenje prometa brojanjem (aquapark, masaža).
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('11111111-0000-0000-0000-000000000001', 'vlasnik@test.local'),
  ('22222222-0000-0000-0000-000000000002', 'djelatnik@test.local'),
  ('33333333-0000-0000-0000-000000000003', 'drugi@test.local');
insert into public.businesses (id, owner_id, name, slug, category, location, is_published, approved_at, plan) values
  ('c0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Aquapark', 'aquapark',
   'aquapark', 'SRID=4326;POINT(15.9 43.7)', true, now(), 'counter'),
  ('c0000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'Plaža Zaborić', 'plaza',
   'beach', 'SRID=4326;POINT(15.95 43.65)', true, now(), 'notebook'),
  ('c0000000-0000-0000-0000-000000000003', '33333333-0000-0000-0000-000000000003', 'Tuđa plaža', 'tudja',
   'beach', 'SRID=4326;POINT(15.96 43.66)', true, now(), 'map');
insert into public.business_members (business_id, user_id, role)
values ('c0000000-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', 'staff');
insert into public.item_types (id, business_id, name, price_cents, tracking, capacity, default_duration_min) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Ulaznica', 1500, 'count', 8, null),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'Masaža 30 min', 3000, 'count', null, 30);
insert into public.item_types (id, business_id, name, price_cents, label_prefix) values
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', 'Ležaljka', 1500, 'L');
select from public.add_units('d0000000-0000-0000-0000-000000000003', 4);

select throws_ok(
  $$ select public.add_units('d0000000-0000-0000-0000-000000000001', 3) $$,
  'P0001', 'Ova vrsta se samo broji i nema pojedinačne komade', 'vrsta koja se broji nema komade'
);
select throws_ok(
  $$ update public.item_types set reservable = true where id = 'd0000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'vrsta koja se broji ne može se rezervirati'
);
select throws_ok(
  $$ update public.item_types set tracking = 'units' where id = 'd0000000-0000-0000-0000-000000000001' $$,
  'P0001', 'Način bilježenja se ne mijenja; dodaj novu vrstu predmeta', 'način bilježenja ostaje isti'
);
select is(public.business_crowd_level('c0000000-0000-0000-0000-000000000001'), 'no_data'::public.crowd_level,
  'bez prodaje danas nema podataka o gužvi');

-- Jučerašnja prodaja (upisana izravno, kao da je bila jučer).
insert into public.counter_sales (business_id, item_type_id, quantity, price_cents, payment_method, paid_at, created_by)
values ('c0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 2, 3000, 'cash',
        public.local_midnight((now() at time zone 'Europe/Zagreb')::date) - interval '3 hours',
        '22222222-0000-0000-0000-000000000002');

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-0000-0000-0000-000000000002","role":"authenticated"}';

select is(
  (select price_cents from public.record_count_sale('d0000000-0000-0000-0000-000000000001', 3, 'cash',
     'e0000000-0000-0000-0000-000000000001')),
  4500, 'djelatnik bilježi 3 ulaznice, cijena iz cjenika'
);
select is(
  (select quantity::int from public.record_count_sale('d0000000-0000-0000-0000-000000000001', 3, 'cash',
     'e0000000-0000-0000-0000-000000000001')),
  3, 'ponovno slanje iz reda čekanja ne upisuje drugi put'
);
select from public.record_count_sale('d0000000-0000-0000-0000-000000000001', 4, 'card');
select from public.record_count_sale('d0000000-0000-0000-0000-000000000002', 1, 'card');
select from public.cancel_count_sale((
  select id from public.record_count_sale('d0000000-0000-0000-0000-000000000001', 1, 'cash')));

select is(
  (select array_agg(item_type_name || ':' || payment_method || ':' || sales || ':' || amount_cents
                    order by item_type_name, payment_method)
     from public.workday_totals('c0000000-0000-0000-0000-000000000001')),
  array['Masaža 30 min:card:1:3000', 'Ulaznica:cash:3:4500', 'Ulaznica:card:4:6000'],
  'promet radnog dana broji komade, bez poništene i jučerašnje prodaje'
);
select is((select count(*)::int from public.counter_sales), 4, 'djelatnik vidi samo današnje prodaje');
select throws_ok(
  $$ select public.cancel_count_sale((select id from public.counter_sales c
       where c.paid_at < public.local_midnight((now() at time zone 'Europe/Zagreb')::date) limit 1)) $$,
  '42501', null, 'djelatnik ne vidi ni ne poništava jučerašnju prodaju'
);
select throws_ok(
  $$ insert into public.counter_sales (business_id, item_type_id, quantity, price_cents, payment_method)
     values ('c0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 1, 0, 'cash') $$,
  '42501', null, 'prodaja se upisuje samo kroz funkciju (cijena iz cjenika)'
);
select is(
  (select expected_cash_cents from public.close_workday('c0000000-0000-0000-0000-000000000001', 4500)),
  4500::int, 'zatvaranje dana računa gotovinu i iz brojanja'
);

-- 7 od 8 gostiju u parku (ulaznica vrijedi cijeli dan) = gužva.
select is(public.business_crowd_level('c0000000-0000-0000-0000-000000000001'), 'busy'::public.crowd_level,
  'gužva iz prodanih ulaznica i kapaciteta');
select is(
  (select max(occupied) from public.occupancy_by_hour('c0000000-0000-0000-0000-000000000001',
     (now() at time zone 'Europe/Zagreb')::date, (now() at time zone 'Europe/Zagreb')::date)
   where total = 8),
  7, 'popunjenost po satu uključuje brojanje'
);

-- Tuđi.
set local request.jwt.claims = '{"sub":"33333333-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok(
  $$ select public.record_count_sale('d0000000-0000-0000-0000-000000000001', 1, 'cash') $$,
  '42501', null, 'tko nije član ne bilježi prodaju'
);
select is((select count(*)::int from public.counter_sales), 0, 'tuđe prodaje nisu vidljive');
select throws_ok(
  $$ select public.copy_item_types('c0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'predmeti se ne kopiraju u tuđu poslovnicu'
);
select is(public.business_crowd_level('c0000000-0000-0000-0000-000000000003'), 'no_data'::public.crowd_level,
  'paket Karta nema gužvu');

-- Vlasnik: nova poslovnica s istim predmetima.
set local request.jwt.claims = '{"sub":"11111111-0000-0000-0000-000000000001","role":"authenticated"}';
insert into public.businesses (id, name, category, location)
values ('c0000000-0000-0000-0000-000000000004', 'Plaža Zaborić 2', 'beach', 'SRID=4326;POINT(15.97 43.64)');
select is(public.copy_item_types('c0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000004'), 1,
  'vlasnik kopira predmete u novu poslovnicu');
select is(
  (select array_agg(label order by position) from public.units
    where business_id = 'c0000000-0000-0000-0000-000000000004'),
  array['L1', 'L2', 'L3', 'L4'], 'kopirani su i komadi s oznakama'
);

select is(
  (select array[sum(revenue_cents), sum(sold_count)]::bigint[] from public.report_season
    where business_id = 'c0000000-0000-0000-0000-000000000001'),
  array[16500, 10]::bigint[], 'izvještaj sezone vlasniku broji i prodaju brojanjem (s jučerašnjom)'
);

select * from finish();
rollback;
