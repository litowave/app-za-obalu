-- Vlastiti opis trajanja cijene i druga cijena kod prodaje (npr. tjedan s popustom).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000011', 'vlasnica@test.local'),
  ('a3000000-0000-0000-0000-000000000013', 'radnik@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000011","role":"authenticated"}';

insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000011', 'Cabane', 'cabane-c', 'beach', 'SRID=4326;POINT(15.92 43.58)');
insert into public.item_types (id, business_id, name, price_cents, label_prefix, price_label) values
  ('d1000000-0000-0000-0000-000000000011', 'f1000000-0000-0000-0000-000000000011', 'Cabana', 9000, 'C',
   'dan, do zalaska sunca');
select public.add_units('d1000000-0000-0000-0000-000000000011', 3);
insert into public.business_invites (business_id, email) values
  ('f1000000-0000-0000-0000-000000000011', 'radnik@test.local');

select is((select price_label from public.item_types where id = 'd1000000-0000-0000-0000-000000000011'),
  'dan, do zalaska sunca', 'cijena ima vlastiti opis trajanja');
select throws_ok(
  $$ update public.item_types set price_label = '' where id = 'd1000000-0000-0000-0000-000000000011' $$,
  '23514', null, 'prazan opis nije dopušten');

-- Dvije cabane na tjedan dana za 400 €.
create temp table sale as
select * from public.record_sale(
  (select array_agg(id order by position) from public.units
   where item_type_id = 'd1000000-0000-0000-0000-000000000011' and position <= 2),
  'cash', (now() at time zone 'Europe/Zagreb')::date + 1, null, 7, null, null, null, 40000);
select is((select count(*)::int from sale), 14, 'prodaja ima zapis po cabani i danu');
select is((select sum(price_cents)::int from public.booking_amounts where group_id = (select group_id from sale limit 1)),
  40000, 'zbroj je točno upisana cijena');
select is((select max(price_cents) - min(price_cents) from public.booking_amounts
           where group_id = (select group_id from sale limit 1)), 1, 'cijena je raspoređena jednako');

select lives_ok($$ select public.set_group_price((select booking_id from sale limit 1), 35000) $$,
  'vlasnica naknadno mijenja cijenu cijele prodaje');
select is((select sum(price_cents)::int from public.booking_amounts where group_id = (select group_id from sale limit 1)),
  35000, 'nova cijena vrijedi za cijelu prodaju');

-- Djelatnik
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-0000-0000-000000000013","role":"authenticated"}';
select public.accept_invites();
select throws_ok(
  $$ select * from public.record_sale(
       (select array_agg(id) from public.units where item_type_id = 'd1000000-0000-0000-0000-000000000011' and position = 3),
       'card', (now() at time zone 'Europe/Zagreb')::date + 1, null, 1, null, null, null, 100) $$,
  '42501', 'Cijenu može promijeniti samo vlasnik ili voditelj', 'djelatnik ne upisuje drugu cijenu');
select throws_ok(
  $$ select public.set_group_price((select booking_id from sale limit 1), 1) $$,
  '42501', 'Cijenu može promijeniti samo vlasnik ili voditelj', 'djelatnik ne mijenja cijenu prodaje');

-- Demo: cabane imaju Cijeli dan, PD1 i PD2.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000011","role":"authenticated"}';
select public.create_demo_business();
select is((select count(*)::int from public.item_type_slots s
           join public.item_types t on t.id = s.item_type_id
           join public.businesses b on b.id = t.business_id
           where b.is_demo and b.owner_id = auth.uid() and t.template_key = 'cabana' and s.archived_at is null),
  3, 'demo cabane imaju Cijeli dan, PD1 i PD2');

select * from finish();
rollback;
