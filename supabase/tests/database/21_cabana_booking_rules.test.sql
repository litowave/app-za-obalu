-- Cabane 7. 12. 2026.: 9:00, 15:00 i zalazak; rezervacije 7 dana unaprijed, za danas do 8:00;
-- PD2 samo za isti dan od 12:00. Rezervacija više dana s e-mailom i napomenom.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values ('11111111-0000-0000-0000-000000000021', 'a21@test.local');
insert into public.businesses (id, owner_id, name, slug, category, location, is_published, approved_at, subscription_until,
                               reservations_enabled, reservation_hold_until)
values ('c0000000-0000-0000-0000-000000000021', '11111111-0000-0000-0000-000000000021', 'Cabane 21', 'cabane-21', 'beach',
        'SRID=4326;POINT(15.9236 43.5876)', true, now(), current_date + 30, true, '11:00');

insert into public.item_types (id, business_id, name, reservable, price_cents, assignment_mode, template_key)
values ('d0000000-0000-0000-0000-000000000021', 'c0000000-0000-0000-0000-000000000021', 'Cabane', true, 9000,
        'guest_choice', 'cabana');
select from public.add_units('d0000000-0000-0000-0000-000000000021', 4);

select is((select string_agg(name || ' ' || to_char(starts_at, 'HH24:MI') || '-' || coalesce(to_char(ends_at, 'HH24:MI'), 'zalazak'), ', ' order by sort_order)
           from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021'),
  'Cijeli dan 09:00-zalazak, PD1 09:00-15:00, PD2 15:00-zalazak', 'nova cabana: 9:00, 15:00 i zalazak');

select is(
  (select array[to_char(opens_at at time zone 'Europe/Zagreb', 'YYYY-MM-DD HH24:MI'),
                to_char(closes_at at time zone 'Europe/Zagreb', 'YYYY-MM-DD HH24:MI')]
     from public.booking_window('d0000000-0000-0000-0000-000000000021', '2027-07-15',
       (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'Cijeli dan'))),
  array['2027-07-08 00:00', '2027-07-15 08:00'],
  'cijeli dan: 7 dana unaprijed, za taj dan do 8:00');

select is(
  (select array[to_char(opens_at at time zone 'Europe/Zagreb', 'YYYY-MM-DD HH24:MI'),
                to_char(closes_at at time zone 'Europe/Zagreb', 'YYYY-MM-DD HH24:MI')]
     from public.booking_window('d0000000-0000-0000-0000-000000000021', '2027-07-15',
       (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'PD2'))),
  array['2027-07-15 12:00', '2027-07-15 23:59'],
  'PD2: samo isti dan od 12:00 do kraja dana');

select is(
  (select hold_until from public.effective_booking_rules('d0000000-0000-0000-0000-000000000021',
     (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'PD2'))),
  null::time, 'PD2: bez roka dolaska, vrijedi do kraja dana');

set local role anon;
select is(
  (select state from public.reservation_availability('d0000000-0000-0000-0000-000000000021', current_date + 2,
     (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'PD2'))),
  'not_yet_open', 'PD2 za neki drugi dan još nije otvoren');

select is(
  (select cardinality(unit_labels) from public.request_reservation(
     'd0000000-0000-0000-0000-000000000021', current_date + 2, 'Ana', '091 555 0001', true,
     array(select id from public.units where item_type_id = 'd0000000-0000-0000-0000-000000000021' order by position limit 1),
     1,
     (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'Cijeli dan'),
     'Ana@Test.hr', 'Htjela bih cijeli tjedan',
     array[current_date + 2, current_date + 3, current_date + 4])),
  1, 'jedna cabana za tri dana');
reset role;

select is(
  (select array_agg(to_char(service_date - current_date, 'FM9') || ' ' || customer_email || ' ' || note order by service_date)
     from public.bookings b join public.units u on u.id = b.unit_id
     where u.item_type_id = 'd0000000-0000-0000-0000-000000000021'),
  array['2 ana@test.hr Htjela bih cijeli tjedan', '3 ana@test.hr Htjela bih cijeli tjedan',
        '4 ana@test.hr Htjela bih cijeli tjedan'],
  'tri dana s e-mailom i napomenom');

set local role anon;
select throws_ok(
  $$ select public.request_reservation('d0000000-0000-0000-0000-000000000021', current_date + 3, 'Ana', '091 999 0001', true,
       array(select id from public.units where item_type_id = 'd0000000-0000-0000-0000-000000000021' order by position desc limit 1),
       1, (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'Cijeli dan'),
       'ana@test.hr') $$,
  'P0001', 'Već imate rezervaciju za ' || to_char(current_date + 3, 'DD.MM.'),
  'isti e-mail, jedna rezervacija po danu');
select throws_ok(
  $$ select public.request_reservation('d0000000-0000-0000-0000-000000000021', current_date + 5, 'Ivo', '091 555 0002', true,
       array(select id from public.units where item_type_id = 'd0000000-0000-0000-0000-000000000021' order by position limit 1),
       1, (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'Cijeli dan'),
       'nije-email') $$,
  'P0001', 'Upišite ime i e-mail', 'e-mail je obavezan');
select throws_ok(
  $$ select public.request_reservation('d0000000-0000-0000-0000-000000000021', current_date + 5, 'Ivo', null, true,
       array(select id from public.units where item_type_id = 'd0000000-0000-0000-0000-000000000021' order by position limit 1),
       1, (select id from public.item_type_slots where item_type_id = 'd0000000-0000-0000-0000-000000000021' and name = 'Cijeli dan'),
       'ivo@test.hr') $$,
  'P0001', 'Broj mobitela nije ispravan', 'mobitel je obavezan');
reset role;

select * from finish();
rollback;
