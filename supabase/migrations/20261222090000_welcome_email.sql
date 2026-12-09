-- Mail dobrodošlice novom iznajmljivaču (9. 12. 2026.).
--
-- Google prijava ne šalje nikakav mail, a potvrda e-maila nije dobrodošlica. Zato baza,
-- čim novi korisnik prvi put ima potvrđen e-mail (Google odmah, e-mail registracija nakon
-- klika na potvrdu, čarobna poveznica nakon klika), zapiše red u welcome_emails i preko
-- pg_net pozove funkciju welcome-email, koja pošalje mail preko Resenda.
--
-- Bez dupliciranja: jedan red po korisniku (primarni ključ), funkcija šalje samo ako
-- sent_at još nije upisan, a Resend dobiva Idempotency-Key po korisniku.
--
-- Ne šalje se: anonimnom računu ("Isprobaj bez registracije") dok ne upiše e-mail,
-- djelatniku ili voditelju kojeg je objekt pozvao (njemu ovaj tekst ne odgovara),
-- ni postojećim korisnicima u trenutku objave (okidač gleda samo promjene od sada).

create table public.welcome_emails (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  -- 'new': sam se registrirao; 'handover': Lito je već unio njegov objekt i predaje mu ga
  variant text not null check (variant in ('new', 'handover')),
  created_at timestamptz not null default now(),
  request_id bigint,
  sent_at timestamptz,
  resend_id text,
  error text
);

alter table public.welcome_emails enable row level security;
-- Bez pravila: čita i piše samo baza (security definer) i funkcija sa service ključem.
revoke all on public.welcome_emails from anon, authenticated;

create function public.queue_welcome_email() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(new.email);
  v_variant text := 'new';
  v_url text;
  v_secret text;
  v_request bigint;
begin
  if coalesce(new.is_anonymous, false) or v_email is null or new.email_confirmed_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null
     and not coalesce(old.is_anonymous, false) then
    return new;
  end if;

  -- Pozvan kao djelatnik ili voditelj: dobrodošlica za iznajmljivača nije za njega.
  if exists (select 1 from public.business_invites i
             where lower(i.email) = v_email and i.role <> 'owner') then
    return new;
  end if;
  if exists (select 1 from public.business_invites i
             where lower(i.email) = v_email and i.role = 'owner' and i.accepted_at is null) then
    v_variant := 'handover';
  end if;

  insert into public.welcome_emails (user_id, email, variant)
  values (new.id, v_email, v_variant)
  on conflict (user_id) do nothing;
  if not found then
    return new;
  end if;

  v_url := public.vault_secret('welcome_email_url');
  v_secret := public.vault_secret('welcome_email_secret');
  if v_url is not null and v_secret is not null
     and to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute $q$
      select net.http_post(
        url := $1,
        body := jsonb_build_object('user_id', $2),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-welcome-secret', $3)
      )
    $q$
    into v_request
    using v_url, new.id, v_secret;
    update public.welcome_emails set request_id = v_request where user_id = new.id;
  end if;
  return new;
exception when others then
  -- Mail nikad ne smije srušiti prijavu ili registraciju.
  raise warning 'Mail dobrodošlice nije u redu za %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke execute on function public.queue_welcome_email() from public, anon, authenticated;

create trigger on_auth_user_welcome
  after insert or update of email_confirmed_at, is_anonymous on auth.users
  for each row execute function public.queue_welcome_email();
