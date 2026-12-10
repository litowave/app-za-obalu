-- Dodatak "Unos prošlih godina": uključi/isključi prije odobrenja, isključivanje odobrenog
-- objekta uz potvrdu administratora, bez Bilježnice nema dodatka.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000027', 'vlasnica27@test.local'),
  ('a2000000-0000-0000-0000-000000000027', 'admin27@test.local');
insert into public.platform_admins (user_id) values ('a2000000-0000-0000-0000-000000000027');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000027","role":"authenticated"}';
insert into public.businesses (id, name, slug, category, location, plan) values
  ('f1000000-0000-0000-0000-000000000027', 'Objekt 27', 'objekt-27', 'beach',
   'SRID=4326;POINT(15.92 43.58)', 'notebook');

-- Prije odobrenja: slobodno uključi i isključi.
select public.set_past_import('f1000000-0000-0000-0000-000000000027', true);
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000027'),
  true, 'uključen prije odobrenja');
select public.set_past_import('f1000000-0000-0000-0000-000000000027', false);
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000027'),
  false, 'isključen prije odobrenja, odmah');

-- Prelazak na Promet isključuje dodatak.
select public.set_past_import('f1000000-0000-0000-0000-000000000027', true);
update public.businesses set plan = 'counter' where id = 'f1000000-0000-0000-0000-000000000027';
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000027'),
  false, 'bez Bilježnice nema dodatka');
update public.businesses set plan = 'notebook' where id = 'f1000000-0000-0000-0000-000000000027';
select public.set_past_import('f1000000-0000-0000-0000-000000000027', true);
reset role;

update public.businesses set approved_at = now() where id = 'f1000000-0000-0000-0000-000000000027';

-- Nakon odobrenja: isključivanje je prijedlog, dodatak vrijedi do potvrde.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000027","role":"authenticated"}';
select public.set_past_import('f1000000-0000-0000-0000-000000000027', false);
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000027'),
  true, 'odobren objekt: dodatak ostaje do potvrde');
select is((select changes from public.business_changes where business_id = 'f1000000-0000-0000-0000-000000000027'),
  '{"past_import": false}'::jsonb, 'isključivanje čeka administratora');

-- Ponovno uključen povlači zahtjev.
select public.set_past_import('f1000000-0000-0000-0000-000000000027', true);
select is((select count(*)::int from public.business_changes where business_id = 'f1000000-0000-0000-0000-000000000027'),
  0, 'ponovno uključen: nema zahtjeva');

-- Zatraženi manji paket ne isključuje dodatak dok ga administrator ne potvrdi.
update public.businesses set plan = 'map' where id = 'f1000000-0000-0000-0000-000000000027';
select is((select plan::text || ' ' || past_import::text from public.businesses
           where id = 'f1000000-0000-0000-0000-000000000027'),
  'notebook true', 'zatražen paket: sve vrijedi do potvrde');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000027","role":"authenticated"}';
select public.approve_business_changes('f1000000-0000-0000-0000-000000000027');
reset role;
select is((select plan::text || ' ' || past_import::text from public.businesses
           where id = 'f1000000-0000-0000-0000-000000000027'),
  'map false', 'potvrđena Karta isključuje dodatak');

-- Potvrđeno isključivanje.
update public.businesses set plan = 'notebook', past_import = true where id = 'f1000000-0000-0000-0000-000000000027';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000027","role":"authenticated"}';
select public.set_past_import('f1000000-0000-0000-0000-000000000027', false);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000027","role":"authenticated"}';
select public.approve_business_changes('f1000000-0000-0000-0000-000000000027');
reset role;
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000027'),
  false, 'administrator potvrdio isključivanje');

-- Djelatnik ili stranac ne mijenja dodatak.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000099","role":"authenticated"}';
select throws_ok(
  $$ select public.set_past_import('f1000000-0000-0000-0000-000000000027', true) $$,
  '42501', null, 'tuđi objekt: zabranjeno');

select * from finish();
rollback;
