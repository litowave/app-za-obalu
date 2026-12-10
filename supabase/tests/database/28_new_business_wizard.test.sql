-- Novi iznajmljivač kroz cijeli čarobnjak (koraci 1-4, Natrag na korake 1 i 2), kako ih
-- radi aplikacija: upis bez čitanja natrag, dodatak, ispravak osnovnog, lokacija, obrt, slanje.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000028', 'prva28@test.local'),
  ('a2000000-0000-0000-0000-000000000028', 'novi28@test.local');

-- Tuđi neobjavljeni objekt istog naziva (novi korisnik ga ne vidi).
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000028","role":"authenticated"}';
insert into public.businesses (id, name, category, location, plan) values
  ('f1000000-0000-0000-0000-000000000028', 'Cabana 28', 'beach',
   'SRID=4326;POINT(15.92 43.58)', 'notebook');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000028","role":"authenticated"}';

-- Korak 2 "Dalje": upis kakav šalje aplikacija (bez owner_id, bez slug, bez čitanja natrag).
select lives_ok($$
  insert into public.businesses (id, name, category, plan, place, location) values
    ('f2000000-0000-0000-0000-000000000028', 'Cabana 28', 'beach', 'notebook', 'Žaborić',
     'SRID=4326;POINT(15.93 43.59)')
$$, 'novi korisnik sprema objekt i lokaciju');
select is((select role::text from public.business_members
           where business_id = 'f2000000-0000-0000-0000-000000000028'
             and user_id = 'a2000000-0000-0000-0000-000000000028'),
  'owner', 'postaje vlasnik');
select isnt((select slug from public.businesses where id = 'f2000000-0000-0000-0000-000000000028'),
  'cabana-28', 'isti naziv kao tuđi objekt: dobiva svoju adresu');
select lives_ok($$ select public.add_past_import('f2000000-0000-0000-0000-000000000028') $$,
  'dodatak unosa prošlih godina');

-- Natrag na korak 1: naziv, vrsta, paket, mjesto.
select lives_ok($$
  update public.businesses set name = 'Cabana 28 Žaborić', category = 'aquapark', plan = 'counter',
    place = 'Žaborić' where id = 'f2000000-0000-0000-0000-000000000028'
$$, 'natrag: ispravak osnovnog');
select is((select past_import from public.businesses where id = 'f2000000-0000-0000-0000-000000000028'),
  false, 'Promet bez dodatka');
update public.businesses set plan = 'notebook' where id = 'f2000000-0000-0000-0000-000000000028';
select lives_ok($$ select public.set_past_import('f2000000-0000-0000-0000-000000000028', true) $$,
  'natrag: dodatak ponovno uključen');

-- Natrag na korak 2: nova lokacija.
select lives_ok($$
  update public.businesses set location = 'SRID=4326;POINT(15.94 43.60)'
  where id = 'f2000000-0000-0000-0000-000000000028'
$$, 'natrag: nova lokacija');
select is((select round(extensions.st_x(location::extensions.geometry)::numeric, 2)
           from public.businesses where id = 'f2000000-0000-0000-0000-000000000028'),
  15.94, 'lokacija spremljena');

-- Korak 4: obrt i slanje na pregled.
select lives_ok($$
  update public.profiles set company_name = 'Obrt 28', company_oib = '12345678903',
    company_address = 'Obala 1, Žaborić' where id = 'a2000000-0000-0000-0000-000000000028'
$$, 'podaci o obrtu');
select lives_ok($$
  update public.businesses set is_published = true where id = 'f2000000-0000-0000-0000-000000000028'
$$, 'slanje na pregled');
select is((select is_published and approved_at is null from public.businesses
           where id = 'f2000000-0000-0000-0000-000000000028'),
  true, 'čeka odobrenje');
reset role;

-- Istekla prijava: jasna poruka umjesto opće o ovlastima.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$
  insert into public.businesses (name, category, location) values
    ('Bez prijave', 'beach', 'SRID=4326;POINT(15.92 43.58)')
$$, '28000', 'Prijava je istekla. Prijavi se ponovno pa nastavi.',
  'bez prijave: poruka da se prijavi ponovno');
reset role;

select * from finish();
rollback;
