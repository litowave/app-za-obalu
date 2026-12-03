-- Cabane: Cijeli dan, PD1 i PD2 te prodaja dijela dana do zalaska nakon zalaska.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000018', 'vlasnica18@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000018","role":"authenticated"}';

-- Daleko na istoku sunce zalazi oko 6:00 UTC, pa je zalazak danas najčešće već prošao.
insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000018', 'Cabane 18', 'cabane-18', 'beach', 'SRID=4326;POINT(179 0)');

insert into public.item_types (id, business_id, name, price_cents, template_key) values
  ('d1000000-0000-0000-0000-000000000018', 'f1000000-0000-0000-0000-000000000018', 'Cabane', 9000, 'cabana');
select public.add_units('d1000000-0000-0000-0000-000000000018', 2);

select is((select string_agg(name, ',' order by sort_order) from public.item_type_slots
           where item_type_id = 'd1000000-0000-0000-0000-000000000018'),
  'Cijeli dan,PD1,PD2', 'nova cabana dobiva Cijeli dan, PD1 i PD2');

update public.item_type_slots set starts_at = '00:00'
where item_type_id = 'd1000000-0000-0000-0000-000000000018' and name = 'Cijeli dan';

select lives_ok(
  $$ select public.record_sale(
       array(select id from public.units where item_type_id = 'd1000000-0000-0000-0000-000000000018' order by position limit 1),
       'cash', null,
       (select id from public.item_type_slots where item_type_id = 'd1000000-0000-0000-0000-000000000018' and name = 'Cijeli dan')) $$,
  'dio dana do zalaska prodaje se i nakon zalaska');
select ok((select ends_at > now() from public.bookings
           where unit_id = (select id from public.units where item_type_id = 'd1000000-0000-0000-0000-000000000018' order by position limit 1)),
  'prodaja vrijedi barem do kraja dana');

insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at)
values ('d1000000-0000-0000-0000-000000000018', 'f1000000-0000-0000-0000-000000000018', 'Rano', '00:00', '00:01');
select throws_ok(
  $$ select public.record_sale(
       array(select id from public.units where item_type_id = 'd1000000-0000-0000-0000-000000000018' order by position desc limit 1),
       'cash', null,
       (select id from public.item_type_slots where item_type_id = 'd1000000-0000-0000-0000-000000000018' and name = 'Rano')) $$,
  'Taj dio dana je već završio', 'dio dana s fiksnim krajem ne prodaje se kad je završio');

select * from finish();
rollback;
