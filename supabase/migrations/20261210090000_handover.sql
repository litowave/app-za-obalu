-- Predaja objekta vlasniku (odluka 3. 12. 2026.).
-- Iznajmljivač se može sam registrirati i unijeti objekt, ili objekt unese Lito
-- (administrator) i preda ga na e-mail iznajmljivača. Kad se on prijavi tim e-mailom,
-- objekt postaje njegov, a dosadašnji vlasnik ga više ne vidi.

-- ===========================================================================
-- Vlasnik objekta mijenja se samo predajom
-- ===========================================================================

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

-- Unutarnji korak: novi vlasnik postaje vlasnik i član, dosadašnji vlasnik izlazi iz objekta.
create function public.transfer_business(p_business_id uuid, p_new_owner uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old uuid;
begin
  select owner_id into v_old from public.businesses where id = p_business_id for update;
  if v_old is null or v_old = p_new_owner then
    return;
  end if;
  update public.businesses set owner_id = p_new_owner where id = p_business_id;
  insert into public.business_members (business_id, user_id, role)
  values (p_business_id, p_new_owner, 'owner')
  on conflict (business_id, user_id) do update set role = 'owner';
  delete from public.business_members where business_id = p_business_id and user_id = v_old;
  update public.business_invites set accepted_at = now()
  where business_id = p_business_id and role = 'owner' and accepted_at is null;
end;
$$;

revoke execute on function public.transfer_business(uuid, uuid) from public, anon, authenticated;

-- Vlasnik predaje objekt na e-mail. Ako račun s tim e-mailom već postoji, predaja je odmah
-- ('done'); inače čeka prvu prijavu ('pending'). Otvorena predaja može biti samo jedna.
create function public.hand_over_business(p_business_id uuid, p_email text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_user uuid;
begin
  if not public.is_business_owner(p_business_id) then
    raise exception 'Objekt predaje samo vlasnik' using errcode = '42501';
  end if;
  if exists (select 1 from public.businesses where id = p_business_id and is_demo) then
    raise exception 'Demo objekt se ne predaje' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Upiši ispravan e-mail' using errcode = 'P0001';
  end if;
  if v_email = (select lower(email) from auth.users where id = auth.uid()) then
    raise exception 'To je tvoj e-mail' using errcode = 'P0001';
  end if;

  delete from public.business_invites
  where business_id = p_business_id and accepted_at is null
    and (role = 'owner' or lower(email) = v_email);
  insert into public.business_invites (business_id, email, role)
  values (p_business_id, v_email, 'owner');

  select id into v_user from auth.users where lower(email) = v_email and not coalesce(is_anonymous, false);
  if v_user is not null then
    perform public.transfer_business(p_business_id, v_user);
    return 'done';
  end if;
  return 'pending';
end;
$$;

revoke execute on function public.hand_over_business(uuid, text) from public, anon;
grant execute on function public.hand_over_business(uuid, text) to authenticated;

-- Nakon prijave: najprije predaje objekata, zatim pozivnice djelatnicima.
create or replace function public.accept_invites() returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text;
  v_inv record;
  n integer := 0;
  m integer;
begin
  select lower(email) into v_email from auth.users
  where id = auth.uid() and not coalesce(is_anonymous, false);
  if v_email is null then
    return 0;
  end if;

  for v_inv in
    select business_id from public.business_invites
    where accepted_at is null and role = 'owner' and lower(email) = v_email
  loop
    perform public.transfer_business(v_inv.business_id, auth.uid());
    n := n + 1;
  end loop;

  insert into public.business_members (business_id, user_id, role)
  select i.business_id, auth.uid(), 'staff'
  from public.business_invites i
  where i.accepted_at is null and i.role = 'staff' and lower(i.email) = v_email
  on conflict (business_id, user_id) do nothing;

  update public.business_invites set accepted_at = now()
  where accepted_at is null and role = 'staff' and lower(email) = v_email;
  get diagnostics m = row_count;
  return n + m;
end;
$$;

revoke execute on function public.accept_invites() from public, anon;

-- ===========================================================================
-- Administracija: objekti koji čekaju odobrenje
-- ===========================================================================

-- Odbijanje vraća objekt u neobjavljene; vlasnik može ispraviti podatke i poslati ponovno.
create function public.reject_business(p_business_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  update public.businesses set is_published = false, approved_at = null, approved_by = null
  where id = p_business_id;
end;
$$;

revoke execute on function public.reject_business(uuid) from public, anon;
grant execute on function public.reject_business(uuid) to authenticated;
grant execute on function public.approve_business(uuid, date) to authenticated;
grant execute on function public.set_subscription(uuid, date) to authenticated;
