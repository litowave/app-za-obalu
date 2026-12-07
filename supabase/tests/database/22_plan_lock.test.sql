-- Paket se tijekom sezone može samo povećati; administrator može sve.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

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

select throws_like(
  $$ update public.businesses set plan = 'map' where id = 'f1000000-0000-0000-0000-000000000022' $$,
  'Paket vrijedi do %', 'manji paket nije moguć do kraja sezone');

select lives_ok(
  $$ update public.businesses set plan = 'notebook' where id = 'f1000000-0000-0000-0000-000000000022' $$,
  'veći paket je moguć');

update public.businesses set plan_locked_until = '2020-01-01' where id = 'f1000000-0000-0000-0000-000000000022';
select isnt((select plan_locked_until from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  '2020-01-01'::date, 'iznajmljivač ne mijenja rok paketa');

set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-000000000022","role":"authenticated"}';
select lives_ok(
  $$ select public.admin_set_plan('f1000000-0000-0000-0000-000000000022', 'map') $$,
  'administrator mijenja paket i tijekom sezone');
reset role;
select is((select plan::text from public.businesses where id = 'f1000000-0000-0000-0000-000000000022'),
  'map', 'paket je promijenjen');

select is(public.plan_season_end('2027-07-15'), '2027-12-31'::date, 'ljeto: do kraja te godine');
select is(public.plan_season_end('2026-12-07'), '2027-12-31'::date, 'od listopada: za sljedeću sezonu');

select * from finish();
rollback;
