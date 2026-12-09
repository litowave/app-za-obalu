-- Unos prošlih godina je dodatak uz Bilježnicu (odluka 8. 12. 2026.): 19 € jednokratno.
-- Bilježnica bez dodatka nema unos prošlih godina (ni ručno, ni Excel, ni slike/PDF).
-- Dodatak vlasnik ili voditelj uključuje kad god želi, samo uz paket Bilježnica.
-- Isključuje ga samo administrator.

alter table public.businesses add column past_import boolean not null default false;

-- Objekti koji su već unosili prošle sezone zadržavaju unos.
update public.businesses b set past_import = true
where b.is_demo or exists (select 1 from public.past_revenue p where p.business_id = b.id);

-- Iznajmljivač ne mijenja dodatak izravno, samo kroz add_past_import.
create function public.businesses_past_import_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Demo objekt ima prošle sezone za pokazati usporedbu godina.
    new.past_import := coalesce(new.is_demo, false);
  else
    new.past_import := old.past_import;
  end if;
  return new;
end;
$$;

create trigger businesses_past_import_guard before insert or update on public.businesses
  for each row execute function public.businesses_past_import_guard();

create function public.add_past_import(p_business_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_business_manager(p_business_id) then
    raise exception 'Dodatak uključuje vlasnik ili voditelj' using errcode = '42501';
  end if;
  if not exists (select 1 from public.businesses
                 where id = p_business_id and plan = 'notebook') then
    raise exception 'Unos prošlih godina dodaje se uz paket Bilježnica' using errcode = 'P0001';
  end if;
  update public.businesses set past_import = true where id = p_business_id;
end;
$$;

revoke execute on function public.add_past_import(uuid) from public, anon;
grant execute on function public.add_past_import(uuid) to authenticated;

-- Spremanje prošlih sezona traži dodatak.
create function public.past_revenue_requires_addon() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_platform_admin()
     and not exists (select 1 from public.businesses
                     where id = new.business_id and (past_import or is_demo)) then
    raise exception 'Unos prošlih godina je dodatak uz Bilježnicu (19 € jednokratno). Uključi ga u Postavkama.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger past_revenue_requires_addon before insert or update on public.past_revenue
  for each row execute function public.past_revenue_requires_addon();
