-- Uloga voditelja: između vlasnika i djelatnika.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000001', 'vlasnik@test.local'),
  ('a2000000-0000-0000-0000-000000000002', 'voditelj@test.local'),
  ('a3000000-0000-0000-0000-000000000003', 'djelatnik@test.local'),
  ('a4000000-0000-0000-0000-000000000004', 'drugi@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000001","role":"authenticated"}';

insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000001', 'Plaža', 'plaza-v', 'beach', 'SRID=4326;POINT(15.92 43.58)');
update public.profiles set company_name = 'Obrt Plaža', company_oib = '69435151530',
  company_address = 'Obala 1, Primošten' where id = auth.uid();
insert into public.item_types (id, business_id, name, price_cents, label_prefix) values
  ('d1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'Ležaljka', 1000, 'L');

select lives_ok(
  $$ insert into public.business_invites (business_id, email, role) values
     ('f1000000-0000-0000-0000-000000000001', 'voditelj@test.local', 'manager'),
     ('f1000000-0000-0000-0000-000000000001', 'djelatnik@test.local', 'staff') $$,
  'vlasnik poziva voditelja i djelatnika');

set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(public.accept_invites(), 1, 'voditelj prihvaća pozivnicu');
select is((select role::text from public.business_members
           where business_id = 'f1000000-0000-0000-0000-000000000001' and user_id = auth.uid()), 'manager',
  'član je s ulogom voditelja');
select ok(public.is_business_manager('f1000000-0000-0000-0000-000000000001')
          and not public.is_business_owner('f1000000-0000-0000-0000-000000000001'),
  'voditelj nije vlasnik');

-- Predmeti, cijene i pravila rezervacija
update public.item_types set price_cents = 1500 where id = 'd1000000-0000-0000-0000-000000000001';
select is((select price_cents from public.item_types where id = 'd1000000-0000-0000-0000-000000000001'), 1500,
  'voditelj mijenja cijenu');
select lives_ok(
  $$ update public.businesses set reservations_enabled = true, reservation_note = 'Plaćanje na ulazu'
     where id = 'f1000000-0000-0000-0000-000000000001' $$,
  'voditelj mijenja pravila rezervacija');
select throws_ok(
  $$ update public.businesses set name = 'Drugo ime' where id = 'f1000000-0000-0000-0000-000000000001' $$,
  '42501', 'Voditelj mijenja samo pravila rezervacija. Ostale postavke objekta mijenja vlasnik.',
  'voditelj ne mijenja profil objekta');
select throws_ok(
  $$ update public.businesses set plan = 'counter' where id = 'f1000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'voditelj ne mijenja paket');
select throws_ok(
  $$ update public.businesses set is_published = true where id = 'f1000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'voditelj ne šalje objekt na kartu');
delete from public.businesses where id = 'f1000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.businesses where id = 'f1000000-0000-0000-0000-000000000001'), 1,
  'voditelj ne briše objekt');
select throws_ok(
  $$ select public.hand_over_business('f1000000-0000-0000-0000-000000000001', 'drugi@test.local') $$,
  '42501', 'Objekt predaje samo vlasnik', 'voditelj ne predaje objekt');

-- Tim
select throws_ok(
  $$ insert into public.business_invites (business_id, email, role)
     values ('f1000000-0000-0000-0000-000000000001', 'drugi@test.local', 'manager') $$,
  '42501', null, 'voditelj ne poziva voditelje');
select lives_ok(
  $$ insert into public.business_invites (business_id, email, role)
     values ('f1000000-0000-0000-0000-000000000001', 'drugi@test.local', 'staff') $$,
  'voditelj poziva djelatnike');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-0000-0000-000000000003","role":"authenticated"}';
select is(public.accept_invites(), 1, 'djelatnik prihvaća pozivnicu');
select ok(not public.is_business_manager('f1000000-0000-0000-0000-000000000001'), 'djelatnik nije voditelj');

set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000002","role":"authenticated"}';
update public.business_members set role = 'manager'
where business_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'a3000000-0000-0000-0000-000000000003';
delete from public.business_members
where business_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'a1000000-0000-0000-0000-000000000001';
select is((select string_agg(role::text, ',' order by role) from public.business_members
           where business_id = 'f1000000-0000-0000-0000-000000000001'), 'owner,manager,staff',
  'voditelj ne dodjeljuje uloge i ne miče vlasnika');
delete from public.business_members
where business_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'a3000000-0000-0000-0000-000000000003';
select is((select count(*)::int from public.business_members
           where business_id = 'f1000000-0000-0000-0000-000000000001'), 2, 'voditelj miče djelatnika');

select is((select string_agg(email, ',' order by role) from public.team_members('f1000000-0000-0000-0000-000000000001')),
  'vlasnik@test.local,voditelj@test.local', 'voditelj vidi tim s e-mailovima');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a4000000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*)::int from public.team_members('f1000000-0000-0000-0000-000000000001')), 0,
  'tuđi tim se ne vidi');

-- Vlasnik vraća voditelja u djelatnike
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000001","role":"authenticated"}';
update public.business_members set role = 'staff'
where business_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'a2000000-0000-0000-0000-000000000002';
select is((select role::text from public.business_members
           where business_id = 'f1000000-0000-0000-0000-000000000001'
             and user_id = 'a2000000-0000-0000-0000-000000000002'), 'staff',
  'vlasnik mijenja ulogu voditelja');

select * from finish();
rollback;
