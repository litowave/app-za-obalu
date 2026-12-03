-- Promjene odobrenog objekta čekaju potvrdu administratora.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('a7777777-0000-0000-0000-000000000007', 'vlasnik7@test.local'),
  ('b8888888-0000-0000-0000-000000000008', 'admin8@test.local');
insert into public.platform_admins (user_id) values ('b8888888-0000-0000-0000-000000000008');
insert into public.businesses (id, owner_id, name, slug, category, location, is_published, approved_at, phone) values
  ('f7000000-0000-0000-0000-000000000001', 'a7777777-0000-0000-0000-000000000007', 'Stara plaža', 'stara-plaza',
   'beach', 'SRID=4326;POINT(15.9 43.6)', true, now(), '091 111 1111'),
  ('f7000000-0000-0000-0000-000000000002', 'a7777777-0000-0000-0000-000000000007', 'Nova plaža', 'nova-plaza',
   'beach', 'SRID=4326;POINT(15.91 43.61)', false, null, null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a7777777-0000-0000-0000-000000000007","role":"authenticated"}';

update public.businesses set name = 'Plaža Sunce', location = 'SRID=4326;POINT(15.95 43.65)',
  reservations_enabled = true
where id = 'f7000000-0000-0000-0000-000000000001';

select is((select name from public.businesses where id = 'f7000000-0000-0000-0000-000000000001'), 'Stara plaža',
  'naziv na karti ostaje stari do potvrde');
select is((select round(lng::numeric, 2) from public.businesses where id = 'f7000000-0000-0000-0000-000000000001'),
  15.90, 'lokacija ostaje stara do potvrde');
select ok((select reservations_enabled from public.businesses where id = 'f7000000-0000-0000-0000-000000000001'),
  'rezervacije se mijenjaju odmah, bez odobrenja');
select is((select changes->>'name' from public.business_changes where business_id = 'f7000000-0000-0000-0000-000000000001'),
  'Plaža Sunce', 'vlasnik vidi svoj prijedlog');

update public.businesses set phone = '092 222 2222' where id = 'f7000000-0000-0000-0000-000000000001';
select is((select changes ?& array['name','location','phone'] from public.business_changes
           where business_id = 'f7000000-0000-0000-0000-000000000001'), true, 'nove promjene se dodaju prijedlogu');

update public.businesses set name = 'Nova plaža d.o.o.' where id = 'f7000000-0000-0000-0000-000000000002';
select is((select name from public.businesses where id = 'f7000000-0000-0000-0000-000000000002'), 'Nova plaža d.o.o.',
  'neodobren objekt mijenja se odmah');

select throws_ok($$ select public.approve_business_changes('f7000000-0000-0000-0000-000000000001') $$,
  '42501', 'Samo administrator', 'vlasnik ne potvrđuje sam');

set local request.jwt.claims = '{"sub":"b8888888-0000-0000-0000-000000000008","role":"authenticated"}';
select lives_ok($$ select public.approve_business_changes('f7000000-0000-0000-0000-000000000001') $$,
  'administrator potvrđuje');
select is((select name from public.businesses where id = 'f7000000-0000-0000-0000-000000000001'), 'Plaža Sunce',
  'nakon potvrde novi naziv');
select is((select round(lng::numeric, 2) || ',' || phone from public.businesses where id = 'f7000000-0000-0000-0000-000000000001'),
  '15.95,092 222 2222', 'nakon potvrde nova lokacija i telefon');
select is((select count(*)::int from public.business_changes), 0, 'prijedlog je obrisan');

set local request.jwt.claims = '{"sub":"a7777777-0000-0000-0000-000000000007","role":"authenticated"}';
update public.businesses set description = 'Krivo' where id = 'f7000000-0000-0000-0000-000000000001';
set local request.jwt.claims = '{"sub":"b8888888-0000-0000-0000-000000000008","role":"authenticated"}';
select public.reject_business_changes('f7000000-0000-0000-0000-000000000001');
select is((select description from public.businesses where id = 'f7000000-0000-0000-0000-000000000001'), null,
  'odbijena promjena nije upisana');

-- Podaci o obrtu
set local request.jwt.claims = '{"sub":"a7777777-0000-0000-0000-000000000007","role":"authenticated"}';
update public.profiles set company_name = 'SUNCE, obrt', company_oib = '69435151530', company_address = 'Žaborić 1'
where id = auth.uid();
select is((select company_oib from public.profiles where id = auth.uid()), '69435151530', 'prvi upis podataka o obrtu ide odmah');
update public.profiles set company_name = 'SUNCE d.o.o.' where id = auth.uid();
select is((select company_name from public.profiles where id = auth.uid()), 'SUNCE, obrt', 'promjena naziva obrta čeka potvrdu');
select is((select changes->>'company_name' from public.profile_changes where user_id = auth.uid()), 'SUNCE d.o.o.',
  'vlasnik vidi prijedlog');
set local request.jwt.claims = '{"sub":"b8888888-0000-0000-0000-000000000008","role":"authenticated"}';
select public.approve_profile_changes('a7777777-0000-0000-0000-000000000007');
select is((select company_name from public.profiles where id = 'a7777777-0000-0000-0000-000000000007'), 'SUNCE d.o.o.',
  'nakon potvrde novi naziv obrta');

select * from finish();
rollback;
