-- Paketi se provode (odluka 10. 12. 2026.):
--   Karta (map)          profil, lokacija i ponuda s cijenama na karti; bez bilježenja.
--   Promet (counter)     uz kartu brojanje prodaje, blagajna i izvještaji; bez komada i rezervacija.
--   Bilježnica (notebook) sve: prodaja po komadu, rezervacije, brojanje, blagajna, izvještaji.
-- Demo objekti imaju sve. Postojeći podaci ostaju i nakon prelaska na manji paket.

create function public.business_plan_allows(p_business_id uuid, p_feature text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select b.is_demo
        or b.plan = 'notebook'
        or (p_feature = 'count' and b.plan = 'counter')
    from public.businesses b where b.id = p_business_id
  ), false);
$$;

revoke execute on function public.business_plan_allows(uuid, text) from public, anon;
grant execute on function public.business_plan_allows(uuid, text) to authenticated;

-- Prodaja i rezervacija po komadu (i rezervacija gosta s karte): samo Bilježnica.
create function public.bookings_plan_check() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.business_plan_allows(new.business_id, 'units') then
    raise exception 'Prodaja i rezervacije po komadu dio su paketa Bilježnica.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- business_id na bookings upisuje okidač iz jedinice, pa ovaj ide iza njega (abecedno).
create trigger bookings_zz_plan_check before insert on public.bookings
  for each row execute function public.bookings_plan_check();

-- Brojanje prodaje (ulaznice, masaže): Promet ili Bilježnica.
create function public.counter_sales_plan_check() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.business_plan_allows(new.business_id, 'count') then
    raise exception 'Bilježenje prometa dio je paketa Promet ili Bilježnica.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger counter_sales_zz_plan_check before insert on public.counter_sales
  for each row execute function public.counter_sales_plan_check();

-- Rezervacije s karte: samo Bilježnica. Prelaskom na manji paket same se isključuju.
-- Ime iza businesses_review: provjerava paket koji stvarno vrijedi (zahtjev za promjenu
-- paketa okidač pregleda vraća na stari).
create function public.businesses_plan_features() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_demo or new.plan = 'notebook' or not new.reservations_enabled then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.reservations_enabled and new.plan is distinct from old.plan then
    new.reservations_enabled := false;
    return new;
  end if;
  raise exception 'Rezervacije s karte dio su paketa Bilježnica.' using errcode = 'P0001';
end;
$$;

create trigger businesses_tier before insert or update on public.businesses
  for each row execute function public.businesses_plan_features();

-- Postojeći objekti koji nisu na Bilježnici: rezervacije isključene.
update public.businesses set reservations_enabled = false
where reservations_enabled and plan <> 'notebook' and not is_demo;
