-- Paket se bira jednom po sezoni. Do kraja sezone iznajmljivač može prijeći samo na veći
-- paket (karta → promet → bilježnica), ne na manji. Administrator može sve.
-- Sezona završava 31.12.; paket odabran od 1.10. vrijedi za sljedeću sezonu.

create function public.plan_season_end(p_day date) returns date
language sql immutable
as $$
  select make_date(extract(year from p_day)::int + case when extract(month from p_day) >= 10 then 1 else 0 end, 12, 31);
$$;

alter table public.businesses add column plan_locked_until date;

update public.businesses
set plan_locked_until = public.plan_season_end((now() at time zone 'Europe/Zagreb')::date)
where plan_locked_until is null;

create function public.businesses_plan_lock() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Zagreb')::date;
begin
  if tg_op = 'INSERT' then
    if new.plan_locked_until is null
       or (current_user in ('authenticated', 'anon') and not public.is_platform_admin()) then
      new.plan_locked_until := public.plan_season_end(v_today);
    end if;
    return new;
  end if;

  if current_user not in ('authenticated', 'anon') or public.is_platform_admin() then
    return new;
  end if;

  if new.plan is distinct from old.plan then
    if old.plan_locked_until >= v_today then
      if new.plan < old.plan then
        raise exception 'Paket vrijedi do %. Do tada možeš prijeći samo na veći paket.',
          to_char(old.plan_locked_until, 'DD.MM.YYYY.')
          using errcode = 'P0001';
      end if;
      new.plan_locked_until := old.plan_locked_until;
    else
      new.plan_locked_until := public.plan_season_end(v_today);
    end if;
  else
    new.plan_locked_until := old.plan_locked_until;
  end if;
  return new;
end;
$$;

-- Ime iza businesses_guard: okidači idu abecedno, provjera vlasništva ide prva.
create trigger businesses_plan_lock before insert or update on public.businesses
  for each row execute function public.businesses_plan_lock();

-- Iznimna promjena paketa tijekom sezone (administracija). Rok paketa ostaje.
create function public.admin_set_plan(p_business_id uuid, p_plan public.business_plan) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  update public.businesses set plan = p_plan where id = p_business_id;
end;
$$;

revoke execute on function public.admin_set_plan(uuid, public.business_plan) from public, anon;
grant execute on function public.admin_set_plan(uuid, public.business_plan) to authenticated;
