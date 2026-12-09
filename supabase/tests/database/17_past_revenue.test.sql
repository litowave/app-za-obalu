-- Prošle sezone: ručni unos, prepisivanje, brisanje i prava.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000017', 'vlasnica17@test.local'),
  ('a3000000-0000-0000-0000-000000000017', 'radnik17@test.local');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000017","role":"authenticated"}';

insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000017', 'Cabane 17', 'cabane-17', 'beach', 'SRID=4326;POINT(15.92 43.58)');
insert into public.business_invites (business_id, email) values
  ('f1000000-0000-0000-0000-000000000017', 'radnik17@test.local');
-- Unos prošlih godina je dodatak uz Bilježnicu (23_past_import_addon).
reset role;
update public.businesses set plan = 'notebook', past_import = true
where id = 'f1000000-0000-0000-0000-000000000017';
set local role authenticated;

select is(public.save_past_revenue('f1000000-0000-0000-0000-000000000017',
  '[{"day":"2017-07-01","amount_cents":12000},{"day":"2017-07-02","amount_cents":15050},
    {"day":"2024-08-15","amount_cents":90000}]'::jsonb, 'Cabane', 'manual'), 3,
  'vlasnica unosi dane iz 2017. i 2024.');
select is(public.save_past_revenue('f1000000-0000-0000-0000-000000000017',
  '[{"day":"2017-07-01","amount_cents":13000}]'::jsonb, 'Cabane', 'import'), 1, 'isti dan se prepisuje');
select is((select amount_cents from public.past_revenue where day = '2017-07-01'), 13000::bigint,
  'vrijedi novi iznos');
select is((select count(*)::int from public.past_revenue), 3, 'nema duplih dana');
select is(public.save_past_revenue('f1000000-0000-0000-0000-000000000017',
  '[{"day":"2017-07-02","amount_cents":null}]'::jsonb, 'Cabane'), 0, 'prazan iznos briše dan');
select throws_ok(
  $$ select public.save_past_revenue('f1000000-0000-0000-0000-000000000017',
       jsonb_build_array(jsonb_build_object('day', (now() at time zone 'Europe/Zagreb')::date, 'amount_cents', 1))) $$,
  '22023', null, 'današnji i budući dani se ne unose ovdje');
select is((select sum(past_cents)::int from public.revenue_by_month('f1000000-0000-0000-0000-000000000017')),
  103000, 'izvještaj po mjesecima zbraja prošle sezone');
select is((select past_cents::int from public.revenue_by_day('f1000000-0000-0000-0000-000000000017', 7)),
  13000, 'izvještaj po danima za srpanj');
insert into public.item_types (id, business_id, name, price_cents, label_style) values
  ('d1000000-0000-0000-0000-000000000017', 'f1000000-0000-0000-0000-000000000017', 'Cabana', 4500, 'letter');
select public.add_units('d1000000-0000-0000-0000-000000000017', 3);
select public.relabel_units('d1000000-0000-0000-0000-000000000017', 'number');
select is((select string_agg(label, ',' order by position) from public.units
           where item_type_id = 'd1000000-0000-0000-0000-000000000017'), '1,2,3', 'slova postaju brojevi');
select is((select label_style::text from public.item_types where id = 'd1000000-0000-0000-0000-000000000017'),
  'number', 'novi komadi nastavljaju brojevima');
select is(public.delete_past_year('f1000000-0000-0000-0000-000000000017', 2017), 1, 'briše se cijela godina');

-- Djelatnik ne vidi i ne unosi.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-0000-0000-000000000017","role":"authenticated"}';
select public.accept_invites();
select is((select count(*)::int from public.past_revenue), 0, 'djelatnik ne vidi prošle sezone');
select throws_ok(
  $$ select public.save_past_revenue('f1000000-0000-0000-0000-000000000017',
       '[{"day":"2020-07-01","amount_cents":1}]'::jsonb) $$,
  '42501', null, 'djelatnik ne unosi prošle sezone');
select throws_ok($$ insert into public.past_revenue (business_id, day, amount_cents)
  values ('f1000000-0000-0000-0000-000000000017', '2020-07-01', 1) $$,
  '42501', null, 'izravan upis u tablicu nije dopušten');

select * from finish();
rollback;
