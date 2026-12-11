-- Zahtjev za objavu bez obaveznih podataka o obrtu (odluka 11. 12. 2026.).
-- Svaki objekt poslan na pregled ulazi u red čekanja. Ako podaci o obrtu nedostaju,
-- administrator to vidi kao napomenu i sam kontaktira vlasnika.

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

-- Administrator vidi e-mail vlasnika objekta da mu se može javiti (npr. za podatke o obrtu).
create function public.admin_owner_emails(p_owner_ids uuid[])
returns table (id uuid, email text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Samo administrator' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text from auth.users u where u.id = any (p_owner_ids);
end;
$$;

revoke execute on function public.admin_owner_emails(uuid[]) from public, anon;
grant execute on function public.admin_owner_emails(uuid[]) to authenticated;

-- Jednokratno (odluka 11. 12. 2026.): test objekt "Obrt Primošten" poslan je na pregled prije
-- ove promjene, ali je slanje bez podataka o obrtu bilo odbijeno. Označava se kao poslan da
-- uđe u red čekanja bez ponovnog slanja. Ostali neposlani objekti ostaju kakvi jesu.
update public.businesses
set is_published = true
where not is_demo
  and approved_at is null
  and not is_published
  and lower(name) like '%obrt%primo%'
  and created_at > '2026-12-01';
