-- Izjava o privatnosti: ime i broj mobitela gosta čuvaju se godinu dana od dana rezervacije.
-- Nakon toga se brišu, a zapis o prodaji ili rezervaciji (datum, mjesto, cijena) ostaje
-- iznajmljivaču za izvještaje. Pokreće se jednom dnevno (pg_cron).

create function public.forget_old_guest_data() returns integer
language sql
security definer
set search_path = ''
as $$
  with done as (
    update public.bookings
    set customer_name = null, customer_phone = null
    where service_date < (now() at time zone 'Europe/Zagreb')::date - interval '1 year'
      and (customer_name is not null or customer_phone is not null)
    returning 1
  )
  select count(*)::integer from done;
$$;

revoke execute on function public.forget_old_guest_data() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('forget-old-guest-data', '15 3 * * *', 'select public.forget_old_guest_data()');
  else
    raise notice 'pg_cron nije dostupan, stari podaci gostiju brišu se ručno';
  end if;
end;
$$;
