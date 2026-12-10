-- Novi objekt (nit 10. 12. 2026.: novi iznajmljivač dobio "nemaš ovlasti" na koraku lokacije).
--
-- 1. Zahtjev bez prijave (istekla ili izgubljena prijava u pregledniku) baza je odbijala
--    općom porukom o ovlastima. Sada jasno kaže da se treba ponovno prijaviti.
-- 2. Adresa objekta (slug) tražila se samo među objektima koje korisnik vidi, pa je novi
--    objekt istog naziva kao tuđi neobjavljeni padao na jedinstvenosti. Sada gleda sve.

create function public.businesses_signed_in() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and auth.uid() is null then
    raise exception 'Prijava je istekla. Prijavi se ponovno pa nastavi.'
      using errcode = '28000';
  end if;
  return new;
end;
$$;

-- Ime počinje s "aa" da se pokrene prije ostalih okidača (abecedno).
create trigger businesses_aa_signed_in before insert or update on public.businesses
  for each row execute function public.businesses_signed_in();

create or replace function public.businesses_default_slug() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  base text;
begin
  if new.slug is null or new.slug = '' then
    base := left(public.slugify(new.name), 50);
    new.slug := base;
    while exists (select 1 from public.businesses where slug = new.slug) loop
      new.slug := base || '-' || substr(md5(random()::text), 1, 4);
    end loop;
  end if;
  return new;
end;
$$;

revoke execute on function public.businesses_default_slug() from public, anon, authenticated;
revoke execute on function public.businesses_signed_in() from public, anon;
