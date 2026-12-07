-- Cijeli dan uvijek postoji uz dijelove dana, i kod kopiranja u novu poslovnicu.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000020', 'vlasnica20@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000020","role":"authenticated"}';

insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000020', 'Objekt 20', 'objekt-20', 'beach', 'SRID=4326;POINT(15.9 43.5)'),
  ('f2000000-0000-0000-0000-000000000020', 'Objekt 20 B', 'objekt-20-b', 'beach', 'SRID=4326;POINT(15.9 43.6)');

-- Predmet bez predloška, vlasnica sama doda samo dvije polovice dana.
insert into public.item_types (id, business_id, name, price_cents) values
  ('d1000000-0000-0000-0000-000000000020', 'f1000000-0000-0000-0000-000000000020', 'Kućice', 8000);
insert into public.item_type_slots (item_type_id, business_id, name, starts_at, ends_at, sort_order) values
  ('d1000000-0000-0000-0000-000000000020', 'f1000000-0000-0000-0000-000000000020', 'PD1', '08:00', '13:00', 1),
  ('d1000000-0000-0000-0000-000000000020', 'f1000000-0000-0000-0000-000000000020', 'PD2', '13:00', null, 2);

select is((select string_agg(name || ' ' || starts_at::text || ' ' || coalesce(ends_at::text, 'zalazak'), ',' order by sort_order)
           from public.item_type_slots where item_type_id = 'd1000000-0000-0000-0000-000000000020'),
  'Cijeli dan 08:00:00 zalazak,PD1 08:00:00 13:00:00,PD2 13:00:00 zalazak',
  'uz PD1 i PD2 dodaje se Cijeli dan od 8:00 do zalaska');

-- Predmet bez dijelova dana ostaje bez njih.
insert into public.item_types (id, business_id, name, price_cents) values
  ('d2000000-0000-0000-0000-000000000020', 'f1000000-0000-0000-0000-000000000020', 'Ležaljke', 1500);
select is((select count(*)::int from public.item_type_slots
           where item_type_id = 'd2000000-0000-0000-0000-000000000020'), 0,
  'predmet bez dijelova dana ne dobiva Cijeli dan');

-- Cabana iz predloška kopirana u drugu poslovnicu: tri dijela dana, bez udvostručenja.
insert into public.item_types (id, business_id, name, price_cents, template_key) values
  ('d3000000-0000-0000-0000-000000000020', 'f1000000-0000-0000-0000-000000000020', 'Cabane', 9000, 'cabana');
select public.copy_item_types('f1000000-0000-0000-0000-000000000020', 'f2000000-0000-0000-0000-000000000020');
select is((select string_agg(s.name, ',' order by s.sort_order) from public.item_type_slots s
           join public.item_types t on t.id = s.item_type_id
           where t.business_id = 'f2000000-0000-0000-0000-000000000020' and t.name = 'Cabane'),
  'Cijeli dan,PD1,PD2', 'kopirana cabana ima Cijeli dan, PD1 i PD2 jednom');
select is((select string_agg(s.name, ',' order by s.sort_order) from public.item_type_slots s
           join public.item_types t on t.id = s.item_type_id
           where t.business_id = 'f2000000-0000-0000-0000-000000000020' and t.name = 'Kućice'),
  'Cijeli dan,PD1,PD2', 'kopirani predmet zadržava svoje dijelove dana');

select * from finish();
rollback;
