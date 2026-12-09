-- Paket: prije odobrenja vlasnik ga mijenja sam, nakon odobrenja svaka promjena čeka
-- administratora (odluka 9. 12. 2026.). Administrator može sve.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000022', 'vlasnica22@test.local'),
  ('a2000000-0000-0000-0000-000000000022', 'admin22@test.local');
insert into public.platform_admins (user_id) values ('a2000000-0000-0000-0000-000000000022');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000022","role":"authenticated"}';
insert into public.businesses (id, name, slug, category, location, plan, plan_locked_until) values
  ('f1000000-0000-0000-0000-000000000022', 'Objekt 22', 'objekt-22', 'beach',
   'SRID=4326;POINT(15.92 43.58)', 'counter', '2020-01-01');

select is((select plan_locked_until from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  public.plan_season_end((now() at time zone 'Europe/Zagreb')::date), 'novi objekt: paket vrijedi do kraja sezone');

update public.businesses set plan = 'map' where id = 'f1000000-0000-0000-0000-000000000022';
select is((select plan::text from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  'map', 'prije odobrenja: vlasnik mijenja paket sam');

update public.businesses set plan_locked_until = '2020-01-01' where id = 'f1000000-0000-0000-0000-000000000022';
select isnt((select plan_locked_until from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  '2020-01-01'::date, 'iznajmljivač ne mijenja rok paketa');

-- Administrator odobrava objekt.
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000022","role":"authenticated"}';
select public.approve_business('f1000000-0000-0000-0000-000000000022');

set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000022","role":"authenticated"}';
select lives_ok(
  $$ update public.businesses set plan = 'notebook' where id = 'f1000000-0000-0000-0000-000000000022' $$,
  'nakon odobrenja: zahtjev za veći paket prolazi');
select is((select plan::text from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  'map', 'paket ostaje dok administrator ne potvrdi');
select is((select changes->>'plan' from public.business_changes where business_id = 'f1000000-0000-0000-0000-000000000022'),
  'notebook', 'zahtjev čeka administratora');

update public.businesses set plan = 'counter' where id = 'f1000000-0000-0000-0000-000000000022';
select is((select changes->>'plan' from public.business_changes where business_id = 'f1000000-0000-0000-0000-000000000022'),
  'counter', 'i manji paket se može zatražiti, vrijedi zadnji zahtjev');

set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000022","role":"authenticated"}';
select lives_ok(
  $$ select public.approve_business_changes('f1000000-0000-0000-0000-000000000022') $$,
  'administrator potvrđuje promjenu paketa');
select is((select plan::text from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  'counter', 'paket je promijenjen nakon potvrde');

select lives_ok(
  $$ select public.admin_set_plan('f1000000-0000-0000-0000-000000000022', 'map') $$,
  'administrator mijenja paket i izravno');
reset role;
select is((select plan::text from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  'map', 'paket je promijenjen');

select is(public.plan_season_end('2027-07-15'), '2027-12-31'::date, 'ljeto: do kraja te godine');
select is(public.plan_season_end('2026-12-07'), '2027-12-31'::date, 'od listopada: za sljedeću sezonu');

select * from finish();
rollback;
