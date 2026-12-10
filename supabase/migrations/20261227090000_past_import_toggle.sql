-- Dodatak "Unos prošlih godina" može se uključiti i isključiti (10. 12. 2026.).
-- Dok objekt nije odobren, vlasnik ga slobodno uključuje i isključuje (odobrava se zajedno
-- s objektom). Nakon odobrenja uključivanje vrijedi odmah, a isključivanje ide administratoru
-- kao prijedlog (business_changes), kao i promjena paketa.
-- Dodatak postoji samo uz Bilježnicu: prelaskom na Kartu ili Promet sam se isključuje.

create function public.set_past_import(p_business_id uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  b public.businesses;
begin
  if not public.is_business_manager(p_business_id) then
    raise exception 'Dodatak mijenja vlasnik ili voditelj' using errcode = '42501';
  end if;
  select * into b from public.businesses where id = p_business_id for update;

  if p_on then
    if b.plan <> 'notebook' then
      raise exception 'Unos prošlih godina dodaje se uz paket Bilježnica' using errcode = 'P0001';
    end if;
    -- Ponovno uključen dodatak povlači zatraženo isključivanje.
    update public.business_changes set changes = changes - 'past_import'
    where business_id = p_business_id and changes ? 'past_import';
    delete from public.business_changes where business_id = p_business_id and changes = '{}';
    update public.businesses set past_import = true where id = p_business_id;
    return;
  end if;

  if not b.past_import then
    return;
  end if;
  if b.approved_at is null or b.is_demo or public.is_platform_admin() then
    update public.businesses set past_import = false where id = p_business_id;
  else
    -- Odobren objekt: isključivanje potvrđuje administrator (record_business_changes traži vlasnika).
    perform public.record_business_changes(p_business_id, jsonb_build_object('past_import', false));
  end if;
end;
$$;

revoke execute on function public.set_past_import(uuid, boolean) from public, anon;
grant execute on function public.set_past_import(uuid, boolean) to authenticated;

-- Stari poziv ostaje za uključivanje.
create or replace function public.add_past_import(p_business_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.set_past_import(p_business_id, true);
end;
$$;

-- Bez Bilježnice nema dodatka. Okidač ide nakon businesses_review (abecedno), pa paket koji
-- odobren objekt tek traži ne isključuje dodatak; isključi ga tek potvrđena promjena paketa.
create function public.businesses_past_import_plan() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan <> 'notebook' and not coalesce(new.is_demo, false) then
    new.past_import := false;
  end if;
  return new;
end;
$$;

create trigger businesses_zz_past_import_plan before insert or update on public.businesses
  for each row execute function public.businesses_past_import_plan();

update public.businesses set past_import = false
where past_import and plan <> 'notebook' and not is_demo;

-- Administrator potvrđuje i isključivanje dodatka.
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
    past_import = case when c ? 'past_import' then (c->>'past_import')::boolean else b.past_import end,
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
    if p_changes ? 'plan' or p_changes ? 'past_import' then
      perform public.queue_admin_push(p_business_id, 'Promjena paketa',
        v_name || ' traži promjenu paketa.');
    else
      perform public.queue_admin_push(p_business_id, 'Promjena za pregled',
        v_name || ' želi promijeniti podatke na karti.');
    end if;
  end if;
end;
$$;
