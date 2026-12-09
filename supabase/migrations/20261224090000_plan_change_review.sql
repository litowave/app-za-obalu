-- Promjena paketa uz odobrenje (odluka 9. 12. 2026., zamjenjuje "samo na veći paket").
-- Dok objekt nije odobren, vlasnik paket mijenja slobodno (odobrava se zajedno s objektom).
-- Nakon odobrenja svaka promjena paketa, na veći ili manji, ide administratoru kao prijedlog
-- (business_changes), a vrijedi stari paket dok je administrator ne potvrdi.

create or replace function public.businesses_plan_lock() returns trigger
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

  -- Iznajmljivač ne mijenja rok paketa. Promjenu paketa odobrenog objekta zadržava
  -- businesses_review (prijedlog za administratora).
  new.plan_locked_until := old.plan_locked_until;
  return new;
end;
$$;

create or replace function public.businesses_review() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_changes jsonb := '{}';
begin
  if current_user not in ('authenticated', 'anon') or public.is_platform_admin()
     or old.approved_at is null or old.is_demo then
    return new;
  end if;

  if new.name is distinct from old.name then
    v_changes := v_changes || jsonb_build_object('name', new.name); new.name := old.name;
  end if;
  if new.category is distinct from old.category then
    v_changes := v_changes || jsonb_build_object('category', new.category); new.category := old.category;
  end if;
  if new.description is distinct from old.description then
    v_changes := v_changes || jsonb_build_object('description', new.description);
    new.description := old.description;
  end if;
  if new.phone is distinct from old.phone then
    v_changes := v_changes || jsonb_build_object('phone', new.phone); new.phone := old.phone;
  end if;
  if new.website is distinct from old.website then
    v_changes := v_changes || jsonb_build_object('website', new.website); new.website := old.website;
  end if;
  if new.address is distinct from old.address then
    v_changes := v_changes || jsonb_build_object('address', new.address); new.address := old.address;
  end if;
  if new.place is distinct from old.place then
    v_changes := v_changes || jsonb_build_object('place', new.place); new.place := old.place;
  end if;
  if new.opening_hours is distinct from old.opening_hours then
    v_changes := v_changes || jsonb_build_object('opening_hours', new.opening_hours);
    new.opening_hours := old.opening_hours;
  end if;
  if new.plan is distinct from old.plan then
    v_changes := v_changes || jsonb_build_object('plan', new.plan); new.plan := old.plan;
  end if;
  if new.location is distinct from old.location then
    v_changes := v_changes || jsonb_build_object('location', jsonb_build_object(
      'lat', extensions.st_y(new.location::extensions.geometry),
      'lng', extensions.st_x(new.location::extensions.geometry)));
    new.location := old.location;
  end if;

  if v_changes = '{}' then
    return new;
  end if;

  perform public.record_business_changes(old.id, v_changes);
  return new;
end;
$$;

create or replace function public.approve_business_changes(p_business_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  select changes into c from public.business_changes where business_id = p_business_id for update;
  if c is null then
    return;
  end if;
  update public.businesses b set
    name = case when c ? 'name' then c->>'name' else b.name end,
    plan = case when c ? 'plan' then (c->>'plan')::public.business_plan else b.plan end,
    category = case when c ? 'category' then (c->>'category')::public.business_category else b.category end,
    description = case when c ? 'description' then c->>'description' else b.description end,
    phone = case when c ? 'phone' then c->>'phone' else b.phone end,
    website = case when c ? 'website' then c->>'website' else b.website end,
    address = case when c ? 'address' then c->>'address' else b.address end,
    place = case when c ? 'place' then c->>'place' else b.place end,
    opening_hours = case when c ? 'opening_hours' then nullif(c->'opening_hours', 'null'::jsonb) else b.opening_hours end,
    location = case when c ? 'location' then extensions.st_setsrid(extensions.st_makepoint(
        (c->'location'->>'lng')::double precision, (c->'location'->>'lat')::double precision), 4326)::extensions.geography
      else b.location end
  where b.id = p_business_id;
  delete from public.business_changes where business_id = p_business_id;
end;
$$;

-- Obavijest administratoru kaže i kad je riječ o paketu.
create or replace function public.record_business_changes(p_business_id uuid, p_changes jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_first boolean;
  v_name text;
begin
  if not public.is_business_owner(p_business_id) then
    raise exception 'Samo vlasnik' using errcode = '42501';
  end if;
  v_first := not exists (select 1 from public.business_changes where business_id = p_business_id);
  insert into public.business_changes (business_id, changes, requested_by)
  values (p_business_id, p_changes, auth.uid())
  on conflict (business_id) do update
    set changes = public.business_changes.changes || excluded.changes,
        requested_by = excluded.requested_by,
        requested_at = now();
  if v_first then
    select name into v_name from public.businesses where id = p_business_id;
    if p_changes ? 'plan' then
      perform public.queue_admin_push(p_business_id, 'Promjena paketa',
        v_name || ' traži promjenu paketa.');
    else
      perform public.queue_admin_push(p_business_id, 'Promjena za pregled',
        v_name || ' želi promijeniti podatke na karti.');
    end if;
  end if;
end;
$$;
