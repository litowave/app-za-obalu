-- Ime i mobitel gosta brišu se nakon godinu dana, zapis ostaje.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values ('a1000000-0000-0000-0000-000000000019', 'vlasnica19@test.local');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000019","role":"authenticated"}';
insert into public.businesses (id, name, slug, category, location) values
  ('f1000000-0000-0000-0000-000000000019', 'Objekt 19', 'objekt-19', 'beach', 'SRID=4326;POINT(15.92 43.58)');
insert into public.item_types (id, business_id, name, price_cents) values
  ('d1000000-0000-0000-0000-000000000019', 'f1000000-0000-0000-0000-000000000019', 'Ležaljka', 1500);
select public.add_units('d1000000-0000-0000-0000-000000000019', 2);
reset role;

insert into public.bookings (unit_id, service_date, status, source, payment_method, customer_name, customer_phone)
select id, case when position = 1 then current_date - 400 else current_date - 30 end,
       'sold', 'phone', 'cash', 'Ana', '+385911111111'
from public.units where item_type_id = 'd1000000-0000-0000-0000-000000000019';

select is(public.forget_old_guest_data(), 1, 'briše se samo starija od godinu dana');
select is((select count(*)::int from public.bookings b join public.units u on u.id = b.unit_id
           where u.item_type_id = 'd1000000-0000-0000-0000-000000000019' and b.customer_phone is not null),
  1, 'nedavna rezervacija zadržava mobitel');
select is((select count(*)::int from public.bookings b join public.units u on u.id = b.unit_id
           where u.item_type_id = 'd1000000-0000-0000-0000-000000000019'), 2, 'zapisi o prodaji ostaju');

select * from finish();
rollback;
