-- Paketi se provode: Karta bez bilježenja, Promet samo brojanje, Bilježnica sve.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values ('a1000000-0000-0000-0000-000000000026', 'v26@test.local');
insert into public.businesses (id, owner_id, name, slug, category, location, plan, reservations_enabled) values
  ('f1000000-0000-0000-0000-000000000026', 'a1000000-0000-0000-0000-000000000026', 'Karta 26', 'karta-26',
   'beach', 'SRID=4326;POINT(15.92 43.58)', 'map', false),
  ('f2000000-0000-0000-0000-000000000026', 'a1000000-0000-0000-0000-000000000026', 'Promet 26', 'promet-26',
   'aquapark', 'SRID=4326;POINT(15.93 43.58)', 'counter', false),
  ('f3000000-0000-0000-0000-000000000026', 'a1000000-0000-0000-0000-000000000026', 'Bilježnica 26', 'biljeznica-26',
   'beach', 'SRID=4326;POINT(15.94 43.58)', 'notebook', true);
insert into public.item_types (id, business_id, name, price_cents, tracking) values
  ('d1000000-0000-0000-0000-000000000026', 'f1000000-0000-0000-0000-000000000026', 'Ležaljke', 1500, 'units'),
  ('d2000000-0000-0000-0000-000000000026', 'f2000000-0000-0000-0000-000000000026', 'Ulaznica', 1500, 'count'),
  ('d4000000-0000-0000-0000-000000000026', 'f1000000-0000-0000-0000-000000000026', 'Ulaznica', 1500, 'count'),
  ('d3000000-0000-0000-0000-000000000026', 'f3000000-0000-0000-0000-000000000026', 'Ležaljke', 1500, 'units');
select from public.add_units('d1000000-0000-0000-0000-000000000026', 2);
select from public.add_units('d3000000-0000-0000-0000-000000000026', 2);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000026","role":"authenticated"}';

select throws_like(
  $$ insert into public.bookings (unit_id, service_date, status, payment_method)
     select id, current_date, 'sold', 'cash' from public.units
     where item_type_id = 'd1000000-0000-0000-0000-000000000026' limit 1 $$,
  '%paketa Bilježnica%', 'Karta: nema prodaje po komadu');
select throws_like(
  $$ select public.record_count_sale('d4000000-0000-0000-0000-000000000026', 1, 'cash') $$,
  '%paketa Promet ili Bilježnica%', 'Karta: nema brojanja');
select lives_ok(
  $$ select public.record_count_sale('d2000000-0000-0000-0000-000000000026', 2, 'cash') $$,
  'Promet: brojanje radi');
select throws_like(
  $$ update public.businesses set reservations_enabled = true where id = 'f2000000-0000-0000-0000-000000000026' $$,
  '%paketa Bilježnica%', 'Promet: nema rezervacija s karte');
select lives_ok(
  $$ insert into public.bookings (unit_id, service_date, status, payment_method)
     select id, current_date, 'sold', 'cash' from public.units
     where item_type_id = 'd3000000-0000-0000-0000-000000000026' limit 1 $$,
  'Bilježnica: prodaja po komadu radi');
reset role;

-- Prelazak na manji paket: rezervacije se same isključe, podaci ostaju.
update public.businesses set plan = 'counter' where id = 'f3000000-0000-0000-0000-000000000026';
select is((select reservations_enabled from public.businesses where id = 'f3000000-0000-0000-0000-000000000026'),
  false, 'manji paket: rezervacije isključene');
select is((select count(*)::int from public.bookings where business_id = 'f3000000-0000-0000-0000-000000000026'),
  1, 'stara prodaja ostaje');

-- Demo ima sve.
update public.businesses set is_demo = true, plan = 'map' where id = 'f1000000-0000-0000-0000-000000000026';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000026","role":"authenticated"}';
select lives_ok(
  $$ select public.record_count_sale('d4000000-0000-0000-0000-000000000026', 1, 'cash') $$,
  'demo: sve radi');
reset role;

select * from finish();
rollback;
