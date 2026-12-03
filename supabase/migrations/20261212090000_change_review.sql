-- Pregled promjena nakon odobrenja (odluka 3. 12. 2026.).
-- Kad je objekt već odobren za kartu, promjene onoga što turist vidi (naziv, vrsta, opis,
-- kontakt, adresa, mjesto, lokacija, radno vrijeme) ne idu odmah na kartu. Spremaju se kao
-- prijedlog, administrator dobiva obavijest, a na karti ostaje stara verzija dok ih ne potvrdi.
-- Cijene, predmeti, rezervacije i blagajna ne traže odobrenje.

create table public.business_changes (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- Novi podaci po polju; lokacija kao {"lat": .., "lng": ..}.
  changes jsonb not null,
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now()
);

alter table public.business_changes enable row level security;
create policy business_changes_select on public.business_changes
  for select to authenticated
  using (public.is_business_member(business_id) or public.is_platform_admin());
-- Vlasnik može povući svoj prijedlog; upisuje ga samo okidač.
create policy business_changes_delete on public.business_changes
  for delete to authenticated
  using (public.is_business_owner(business_id) or public.is_platform_admin());

-- Obavijest svim administratorima (web push na njihove uređaje).
create function public.queue_admin_push(p_business_id uuid, p_title text, p_body text)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_tokens text[];
  v_id bigint;
  v_request bigint;
  v_url text := public.vault_secret('push_function_url');
  v_secret text := public.vault_secret('push_function_secret');
begin
  select array_agg(distinct t.token order by t.token) into v_tokens
  from public.push_tokens t
  join public.platform_admins a on a.user_id = t.user_id
  where t.platform = 'web';
  if v_tokens is null then
    return null;
  end if;

  insert into public.push_messages (business_id, group_id, title, body, data, tokens)
  values (p_business_id, gen_random_uuid(), p_title, p_body,
          jsonb_build_object('url', '/admin', 'business_id', p_business_id), v_tokens)
  returning id into v_id;

  if v_url is not null and v_secret is not null
     and to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute $q$
      select net.http_post(
        url := $1,
        body := jsonb_build_object('message_id', $2),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', $3)
      )
    $q$
    into v_request
    using v_url, v_id, v_secret;
    update public.push_messages set request_id = v_request where id = v_id;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.queue_admin_push(uuid, text, text) from public, anon, authenticated;

-- Upis prijedloga (security definer, jer korisnik nema pravo pisati u tablicu izravno).
create function public.record_business_changes(p_business_id uuid, p_changes jsonb) returns void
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
    perform public.queue_admin_push(p_business_id, 'Promjena za pregled',
      v_name || ' želi promijeniti podatke na karti.');
  end if;
end;
$$;

revoke execute on function public.record_business_changes(uuid, jsonb) from public, anon;
-- Okidač radi kao korisnik; funkcija sama provjerava da je pozivatelj vlasnik.
grant execute on function public.record_business_changes(uuid, jsonb) to authenticated;

-- Okidač: promjene odobrenog objekta idu u prijedlog, a redak ostaje kakav je bio.
-- Namjerno bez security definer: current_user mora biti uloga iz aplikacije.
create function public.businesses_review() returns trigger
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

create trigger businesses_review before update on public.businesses
  for each row execute function public.businesses_review();

-- Obavijest i za novi zahtjev za objavu.
create function public.businesses_publish_request() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.is_published and new.approved_at is null and not new.is_demo
     and (tg_op = 'INSERT' or not old.is_published) then
    perform public.queue_admin_push(new.id, 'Novi zahtjev za kartu', new.name || ' čeka odobrenje.');
  end if;
  return null;
end;
$$;

create trigger businesses_publish_request after insert or update of is_published on public.businesses
  for each row execute function public.businesses_publish_request();

-- Administrator potvrđuje prijedlog: podaci se upisuju i odmah su na karti.
create function public.approve_business_changes(p_business_id uuid) returns void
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

create function public.reject_business_changes(p_business_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  delete from public.business_changes where business_id = p_business_id;
end;
$$;

revoke execute on function public.approve_business_changes(uuid) from public, anon;
revoke execute on function public.reject_business_changes(uuid) from public, anon;
grant execute on function public.approve_business_changes(uuid) to authenticated;
grant execute on function public.reject_business_changes(uuid) to authenticated;

-- ===========================================================================
-- Podaci o obrtu nakon odobrenja
-- ===========================================================================

-- Kad vlasnik ima objekt na karti, promjena naziva obrta, OIB-a ili adrese čeka potvrdu.
-- Prvi upis (prazna polja) ide odmah.
create table public.profile_changes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  changes jsonb not null,
  requested_at timestamptz not null default now()
);

alter table public.profile_changes enable row level security;
create policy profile_changes_select on public.profile_changes
  for select to authenticated using (user_id = auth.uid() or public.is_platform_admin());
create policy profile_changes_delete on public.profile_changes
  for delete to authenticated using (user_id = auth.uid() or public.is_platform_admin());

create function public.record_profile_changes(p_changes jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_first boolean;
  v_biz uuid;
  v_name text;
begin
  v_first := not exists (select 1 from public.profile_changes where user_id = auth.uid());
  insert into public.profile_changes (user_id, changes)
  values (auth.uid(), p_changes)
  on conflict (user_id) do update
    set changes = public.profile_changes.changes || excluded.changes, requested_at = now();
  if v_first then
    select id, name into v_biz, v_name from public.businesses
    where owner_id = auth.uid() and approved_at is not null and not is_demo
    order by approved_at limit 1;
    perform public.queue_admin_push(v_biz, 'Promjena podataka o obrtu',
      v_name || ': vlasnik je promijenio podatke o obrtu.');
  end if;
end;
$$;

revoke execute on function public.record_profile_changes(jsonb) from public, anon;
grant execute on function public.record_profile_changes(jsonb) to authenticated;

create function public.profiles_review() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_changes jsonb := '{}';
begin
  if current_user not in ('authenticated', 'anon') or public.is_platform_admin()
     or not exists (select 1 from public.businesses
                    where owner_id = old.id and approved_at is not null and not is_demo) then
    return new;
  end if;
  if old.company_name is not null and new.company_name is distinct from old.company_name then
    v_changes := v_changes || jsonb_build_object('company_name', new.company_name);
    new.company_name := old.company_name;
  end if;
  if old.company_oib is not null and new.company_oib is distinct from old.company_oib then
    v_changes := v_changes || jsonb_build_object('company_oib', new.company_oib);
    new.company_oib := old.company_oib;
  end if;
  if old.company_address is not null and new.company_address is distinct from old.company_address then
    v_changes := v_changes || jsonb_build_object('company_address', new.company_address);
    new.company_address := old.company_address;
  end if;
  if v_changes <> '{}' then
    perform public.record_profile_changes(v_changes);
  end if;
  return new;
end;
$$;

create trigger profiles_review before update on public.profiles
  for each row execute function public.profiles_review();

create function public.approve_profile_changes(p_user_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  select changes into c from public.profile_changes where user_id = p_user_id for update;
  if c is null then
    return;
  end if;
  update public.profiles p set
    company_name = case when c ? 'company_name' then c->>'company_name' else p.company_name end,
    company_oib = case when c ? 'company_oib' then c->>'company_oib' else p.company_oib end,
    company_address = case when c ? 'company_address' then c->>'company_address' else p.company_address end
  where p.id = p_user_id;
  delete from public.profile_changes where user_id = p_user_id;
end;
$$;

create function public.reject_profile_changes(p_user_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  delete from public.profile_changes where user_id = p_user_id;
end;
$$;

revoke execute on function public.approve_profile_changes(uuid) from public, anon;
revoke execute on function public.reject_profile_changes(uuid) from public, anon;
grant execute on function public.approve_profile_changes(uuid) to authenticated;
grant execute on function public.reject_profile_changes(uuid) to authenticated;
