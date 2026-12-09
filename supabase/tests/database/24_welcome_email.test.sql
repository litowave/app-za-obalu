-- Mail dobrodošlice: jednom po korisniku, samo s potvrđenim e-mailom, ne djelatnicima.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Google: e-mail potvrđen odmah pri stvaranju računa.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a1000000-0000-0000-0000-000000000024', 'Google24@test.local', now(), '{"full_name":"Ana Anić"}');
select is((select email || ' ' || variant from public.welcome_emails
           where user_id = 'a1000000-0000-0000-0000-000000000024'),
  'google24@test.local new', 'Google prijava: zapisan mail dobrodošlice');

-- E-mail registracija: tek nakon potvrde.
insert into auth.users (id, email) values ('a2000000-0000-0000-0000-000000000024', 'mail24@test.local');
select is((select count(*)::int from public.welcome_emails
           where user_id = 'a2000000-0000-0000-0000-000000000024'), 0, 'nepotvrđen e-mail: još ništa');
update auth.users set email_confirmed_at = now() where id = 'a2000000-0000-0000-0000-000000000024';
select is((select count(*)::int from public.welcome_emails
           where user_id = 'a2000000-0000-0000-0000-000000000024'), 1, 'nakon potvrde: zapisan');

-- Ponovna potvrda (promjena e-maila) ne šalje drugi put.
update auth.users set email_confirmed_at = null where id = 'a2000000-0000-0000-0000-000000000024';
update auth.users set email_confirmed_at = now() where id = 'a2000000-0000-0000-0000-000000000024';
select is((select count(*)::int from public.welcome_emails
           where user_id = 'a2000000-0000-0000-0000-000000000024'), 1, 'bez dupliciranja');

-- Anonimni račun (Isprobaj bez registracije) ne dobiva ništa dok ne upiše e-mail.
insert into auth.users (id, is_anonymous) values ('a3000000-0000-0000-0000-000000000024', true);
select is((select count(*)::int from public.welcome_emails
           where user_id = 'a3000000-0000-0000-0000-000000000024'), 0, 'anonimni: ništa');
update auth.users set email = 'demo24@test.local', email_confirmed_at = now(), is_anonymous = false
  where id = 'a3000000-0000-0000-0000-000000000024';
select is((select count(*)::int from public.welcome_emails
           where user_id = 'a3000000-0000-0000-0000-000000000024'), 1, 'anonimni s potvrđenim e-mailom: zapisan');

-- Djelatnik pozvan u objekt ne dobiva mail za iznajmljivače; predaja objekta dobiva drugi tekst.
insert into public.businesses (id, owner_id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000024', 'a1000000-0000-0000-0000-000000000024', 'Objekt 24',
   'objekt-24', 'beach', 'SRID=4326;POINT(15.92 43.58)');
insert into public.business_invites (business_id, email, role) values
  ('f1000000-0000-0000-0000-000000000024', 'djelatnik24@test.local', 'staff'),
  ('f1000000-0000-0000-0000-000000000024', 'vlasnik24@test.local', 'owner');
insert into auth.users (id, email, email_confirmed_at) values
  ('a4000000-0000-0000-0000-000000000024', 'djelatnik24@test.local', now()),
  ('a5000000-0000-0000-0000-000000000024', 'Vlasnik24@test.local', now());
select is((select count(*)::int from public.welcome_emails
           where user_id = 'a4000000-0000-0000-0000-000000000024'), 0, 'djelatnik: ništa');
select is((select variant from public.welcome_emails
           where user_id = 'a5000000-0000-0000-0000-000000000024'), 'handover', 'predaja objekta: drugi tekst');

-- Prijavljeni korisnik ne vidi tablicu.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000024","role":"authenticated"}';
select throws_ok($$ select * from public.welcome_emails $$, '42501', null, 'korisnik ne čita welcome_emails');

select * from finish();
rollback;
