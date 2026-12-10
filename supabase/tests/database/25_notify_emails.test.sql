-- Mailovi: potvrda rezervacije gostu, odobren objekt vlasniku, zahtjevi administratoru.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000025', 'Vlasnik25@test.local'),
  ('a2000000-0000-0000-0000-000000000025', 'admin25@test.local');
insert into public.platform_admins (user_id) values ('a2000000-0000-0000-0000-000000000025');

-- Novi objekt vlasnik šalje na pregled: administrator dobiva mail.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000025","role":"authenticated"}';
insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000025', 'Objekt 25', 'objekt-25', 'beach', 'SRID=4326;POINT(15.92 43.58)');
update public.profiles set company_name = 'Obrt 25', company_oib = '69435151530', company_address = 'Ulica 1, Primošten'
  where id = 'a1000000-0000-0000-0000-000000000025';
update public.businesses set is_published = true where id = 'f1000000-0000-0000-0000-000000000025';
reset role;

select is((select count(*)::int from public.email_outbox where kind = 'admin'
           and payload->>'business_id' = 'f1000000-0000-0000-0000-000000000025'),
  1, 'zahtjev za kartu: mail administratoru');
select is((select to_email from public.email_outbox where kind = 'admin' limit 1),
  null, 'adresu administratora bira funkcija');

-- Administrator odobrava: vlasnik dobiva mail, samo jednom.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000025","role":"authenticated"}';
select public.approve_business('f1000000-0000-0000-0000-000000000025');
reset role;
select is((select to_email from public.email_outbox where kind = 'business_approved'),
  'vlasnik25@test.local', 'odobren objekt: mail vlasniku');
update public.businesses set name = 'Objekt 25 novi' where id = 'f1000000-0000-0000-0000-000000000025';
select is((select count(*)::int from public.email_outbox where kind = 'business_approved'),
  1, 'druga promjena objekta ne šalje ponovno');

-- Gost rezervira: jedna potvrda za cijelu rezervaciju, na jeziku karte.
update public.businesses set reservations_enabled = true where id = 'f1000000-0000-0000-0000-000000000025';
insert into public.item_types (id, business_id, name, reservable, price_cents)
values ('d0000000-0000-0000-0000-000000000025', 'f1000000-0000-0000-0000-000000000025', 'Pedaline', true, 2000);
select from public.add_units('d0000000-0000-0000-0000-000000000025', 4);

set local role anon;
select lives_ok($$
  select public.request_reservation('d0000000-0000-0000-0000-000000000025', current_date + 2, 'Hans Müller',
    '+49 151 2345678', true, null, 2, null, 'Hans@Test.de', null,
    array[current_date + 2, current_date + 3], 'de') $$,
  'rezervacija s jezikom');
reset role;
select is((select count(*)::int from public.email_outbox where kind = 'reservation_guest'),
  1, 'jedna potvrda za dva dana i dva mjesta');
select is((select to_email || ' ' || (payload->>'locale') from public.email_outbox where kind = 'reservation_guest'),
  'hans@test.de de', 'potvrda na gostov e-mail i njemački');

-- Stari poziv bez jezika i dalje radi (engleski).
set local role anon;
select public.request_reservation('d0000000-0000-0000-0000-000000000025', current_date + 4, 'Ana',
  '091 555 0025', true, null, 1, null, 'ana25@test.hr');
reset role;
select is((select payload->>'locale' from public.email_outbox
           where kind = 'reservation_guest' and to_email = 'ana25@test.hr'),
  'en', 'bez jezika: engleski');

select * from finish();
rollback;
