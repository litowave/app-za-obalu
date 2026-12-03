-- Predaja objekta vlasniku i odobravanje (administracija).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('a1111111-0000-0000-0000-000000000001', 'lito@test.local'),
  ('b2222222-0000-0000-0000-000000000002', 'postoji@test.local');
insert into public.platform_admins (user_id) values ('a1111111-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1111111-0000-0000-0000-000000000001","role":"authenticated"}';

insert into public.businesses (id, name, slug, category, location, is_published) values
  ('f0000000-0000-0000-0000-000000000001', 'Plaža Prva', 'prva', 'beach', 'SRID=4326;POINT(15.92 43.58)', true),
  ('f0000000-0000-0000-0000-000000000002', 'Plaža Druga', 'druga', 'beach', 'SRID=4326;POINT(15.93 43.59)', true);

select throws_ok(
  $$ update public.businesses set owner_id = 'b2222222-0000-0000-0000-000000000002'
     where id = 'f0000000-0000-0000-0000-000000000001' $$,
  '42501', 'Vlasnik se mijenja samo predajom objekta', 'vlasnik se ne mijenja izravno, ni administratoru'
);
select throws_ok(
  $$ select public.hand_over_business('f0000000-0000-0000-0000-000000000001', 'lito@test.local') $$,
  'P0001', 'To je tvoj e-mail', 'ne predaje se samom sebi'
);

-- Postojeći račun: predaja odmah.
select is(public.hand_over_business('f0000000-0000-0000-0000-000000000001', ' Postoji@Test.local '), 'done',
  'postojeći račun dobiva objekt odmah');
select is((select count(*)::int from public.businesses where id = 'f0000000-0000-0000-0000-000000000001'), 1,
  'administrator i dalje vidi objekt');
select ok(not public.is_business_member('f0000000-0000-0000-0000-000000000001'),
  'dosadašnji vlasnik više nije član');

-- Novi e-mail: čeka prvu prijavu.
select is(public.hand_over_business('f0000000-0000-0000-0000-000000000002', 'novi@test.local'), 'pending',
  'bez računa predaja čeka prijavu');
select is((select count(*)::int from public.business_invites
           where business_id = 'f0000000-0000-0000-0000-000000000002' and role = 'owner' and accepted_at is null), 1,
  'vlasnik vidi otvorenu predaju');
select ok(public.is_business_owner('f0000000-0000-0000-0000-000000000002'), 'do prijave objekt ostaje kod Lita');

-- Odobravanje
select lives_ok($$ select public.approve_business('f0000000-0000-0000-0000-000000000002') $$, 'administrator odobrava');

-- Iznajmljivač se tek sada registrira.
reset role;
insert into auth.users (id, email) values ('c3333333-0000-0000-0000-000000000003', 'novi@test.local');
set local role authenticated;
set local request.jwt.claims = '{"sub":"c3333333-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok($$ select public.reject_business('f0000000-0000-0000-0000-000000000002') $$,
  '42501', 'Samo administrator', 'iznajmljivač ne odbija objekte');
select is(public.accept_invites(), 1, 'prvom prijavom preuzima objekt');
select is((select owner_id from public.businesses where id = 'f0000000-0000-0000-0000-000000000002'),
  'c3333333-0000-0000-0000-000000000003'::uuid, 'novi vlasnik upisan');
select is((select role::text from public.business_members
           where business_id = 'f0000000-0000-0000-0000-000000000002' and user_id = auth.uid()), 'owner',
  'novi vlasnik je član s ulogom vlasnika');
select is((select count(*)::int from public.business_members
           where business_id = 'f0000000-0000-0000-0000-000000000002'), 1, 'Lito više nije član');

select * from finish();
rollback;
