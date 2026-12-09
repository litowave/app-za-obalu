-- Unos prošlih godina je dodatak uz Bilježnicu.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000023', 'vlasnica23@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000023","role":"authenticated"}';
insert into public.businesses (id, name, slug, category, location, plan, past_import) values
  ('f1000000-0000-0000-0000-000000000023', 'Objekt 23', 'objekt-23', 'beach',
   'SRID=4326;POINT(15.92 43.58)', 'counter', true);

select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000023'),
  false, 'novi objekt nema dodatak, i kad ga pokuša sam upisati');

select throws_like(
  $$ select public.save_past_revenue('f1000000-0000-0000-0000-000000000023',
       '[{"day": "2024-07-01", "amount_cents": 12000}]'::jsonb) $$,
  'Unos prošlih godina je dodatak%', 'bez dodatka nema unosa prošlih godina');

select throws_like(
  $$ select public.add_past_import('f1000000-0000-0000-0000-000000000023') $$,
  '%uz paket Bilježnica%', 'dodatak samo uz Bilježnicu');

update public.businesses set plan = 'notebook' where id = 'f1000000-0000-0000-0000-000000000023';
update public.businesses set past_import = true where id = 'f1000000-0000-0000-0000-000000000023';
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000023'),
  false, 'izravna promjena dodatka ne prolazi');

select lives_ok(
  $$ select public.add_past_import('f1000000-0000-0000-0000-000000000023') $$,
  'vlasnica uključuje dodatak uz Bilježnicu');

select is(public.save_past_revenue('f1000000-0000-0000-0000-000000000023',
  '[{"day": "2024-07-01", "amount_cents": 12000}]'::jsonb), 1, 's dodatkom se unos sprema');

update public.businesses set past_import = false where id = 'f1000000-0000-0000-0000-000000000023';
select is((select past_import from public.businesses where id = 'f1000000-0000-0000-0000-000000000023'),
  true, 'iznajmljivač ne isključuje dodatak');

select * from finish();
rollback;
