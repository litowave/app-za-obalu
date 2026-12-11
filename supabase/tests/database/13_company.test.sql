-- Podaci o obrtu prije zahtjeva za objavu na karti.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('d4444444-0000-0000-0000-000000000004', 'obrt@test.local'),
  ('e5555555-0000-0000-0000-000000000005', 'admin2@test.local');
insert into public.platform_admins (user_id) values ('e5555555-0000-0000-0000-000000000005');

select ok(public.oib_valid('69435151530'), 'ispravan OIB prolazi');
select ok(not public.oib_valid('69435151531'), 'kriva kontrolna znamenka ne prolazi');
select ok(not public.oib_valid('1234567890'), 'deset znamenki ne prolazi');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d4444444-0000-0000-0000-000000000004","role":"authenticated"}';
insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000001', 'Ležaljke Obrt', 'lezaljke-obrt', 'beach', 'SRID=4326;POINT(15.94 43.64)');

select lives_ok(
  $$ update public.businesses set is_published = true where id = 'f1000000-0000-0000-0000-000000000001' $$,
  'zahtjev za objavu prolazi i bez podataka o obrtu'
);
select is((select approved_at from public.businesses where id = 'f1000000-0000-0000-0000-000000000001'),
  null, 'poslan objekt čeka odobrenje');
update public.businesses set is_published = false where id = 'f1000000-0000-0000-0000-000000000001';
select throws_ok(
  $$ update public.profiles set company_oib = '12345678901' where id = auth.uid() $$,
  '23514', null, 'neispravan OIB se ne sprema'
);
update public.profiles
set company_name = 'LEŽALJKE, obrt za usluge', company_oib = '69435151530', company_address = 'Žaborić, Bubnja 1'
where id = auth.uid();
select lives_ok(
  $$ update public.businesses set is_published = true where id = 'f1000000-0000-0000-0000-000000000001' $$,
  's podacima o obrtu zahtjev prolazi'
);
select is((select count(*)::int from public.profiles), 1, 'iznajmljivač vidi samo svoj profil');

set local request.jwt.claims = '{"sub":"e5555555-0000-0000-0000-000000000005","role":"authenticated"}';
select is((select company_oib from public.profiles where id = 'd4444444-0000-0000-0000-000000000004'),
  '69435151530', 'administrator vidi OIB vlasnika');
select is((select email from public.admin_owner_emails(array['d4444444-0000-0000-0000-000000000004'::uuid])),
  'obrt@test.local', 'administrator vidi e-mail vlasnika');

set local request.jwt.claims = '{"sub":"d4444444-0000-0000-0000-000000000004","role":"authenticated"}';
select throws_ok(
  $$ select * from public.admin_owner_emails(array['e5555555-0000-0000-0000-000000000005'::uuid]) $$,
  '42501', 'Samo administrator', 'iznajmljivač ne vidi tuđe e-mailove'
);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.profiles), 0, 'turist ne vidi podatke o obrtu');

select * from finish();
rollback;
