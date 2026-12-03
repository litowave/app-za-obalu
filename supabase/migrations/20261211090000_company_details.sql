-- Podaci o obrtu ili tvrtki iznajmljivača (odluka 3. 12. 2026.): naziv, OIB i adresa sjedišta.
-- Traže se prije prvog zahtjeva za objavu na karti. Administrator ih provjerava u obrtnom ili
-- sudskom registru prije odobrenja, a služe i za izdavanje računa. Turisti ih ne vide.

-- OIB: 11 znamenki s kontrolnom znamenkom (ISO 7064, MOD 11,10).
create function public.oib_valid(p_oib text) returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  a integer := 10;
  i integer;
begin
  if p_oib is null or p_oib !~ '^[0-9]{11}$' then
    return false;
  end if;
  for i in 1..10 loop
    a := (a + substr(p_oib, i, 1)::integer) % 10;
    if a = 0 then a := 10; end if;
    a := (a * 2) % 11;
  end loop;
  return (11 - a) % 10 = substr(p_oib, 11, 1)::integer;
end;
$$;

alter table public.profiles
  add column company_name text check (company_name is null or length(trim(company_name)) between 2 and 200),
  add column company_oib text check (company_oib is null or public.oib_valid(company_oib)),
  add column company_address text check (company_address is null or length(trim(company_address)) between 5 and 300);

-- Administrator vidi podatke vlasnika objekata radi provjere i računa.
create policy profiles_select_admin on public.profiles
  for select to authenticated using (public.is_platform_admin());

create function public.has_company_details(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and company_name is not null and company_oib is not null
      and company_address is not null
  );
$$;

revoke execute on function public.has_company_details(uuid) from public, anon;
grant execute on function public.has_company_details(uuid) to authenticated;

-- Zahtjev za objavu (is_published postaje true) traži podatke o obrtu vlasnika.
create or replace function public.businesses_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    raise exception 'Vlasnik se mijenja samo predajom objekta' using errcode = '42501';
  end if;
  if public.is_platform_admin() then
    return new;
  end if;
  if new.is_published and not new.is_demo
     and (tg_op = 'INSERT' or not old.is_published)
     and not public.has_company_details(new.owner_id) then
    raise exception 'Prije zahtjeva za objavu upiši podatke o obrtu ili tvrtki (naziv, OIB, adresa)'
      using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    if new.approved_at is not null or new.approved_by is not null
       or new.subscription_until is not null or new.is_demo then
      raise exception 'Odobrenje, pretplatu i demo postavlja samo administrator' using errcode = '42501';
    end if;
  elsif new.approved_at is distinct from old.approved_at
     or new.approved_by is distinct from old.approved_by
     or new.subscription_until is distinct from old.subscription_until
     or new.is_demo is distinct from old.is_demo then
    raise exception 'Odobrenje, pretplatu i demo postavlja samo administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;
