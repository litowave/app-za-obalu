-- Mailovi uz rezervacije i odobravanje (odluka 9. 12. 2026.):
--   1. gost dobiva potvrdu rezervacije na e-mail (na jeziku karte),
--   2. vlasnik dobiva mail kad administrator odobri objekt (na karti je i bilježnica je otvorena),
--   3. administrator dobiva mail za svaki zahtjev koji mu inače stiže kao push (novi objekt,
--      promjena podataka, obrta ili paketa).
--
-- Baza upiše red u email_outbox i preko pg_net pozove funkciju notify-email, koja pošalje mail
-- preko Resenda. Koristi istu tajnu kao mail dobrodošlice (welcome_email_secret u Vaultu,
-- WELCOME_EMAIL_SECRET u funkcijama), a adresu funkcije izvodi iz welcome_email_url,
-- pa ne treba nikakvo novo postavljanje. Bez tih tajni redovi samo ostaju u tablici.

create table public.email_outbox (
  id bigint generated always as identity primary key,
  -- reservation_guest | business_approved | admin
  kind text not null check (kind in ('reservation_guest', 'business_approved', 'admin')),
  -- null za kind 'admin': funkcija šalje na ADMIN_EMAIL (zadano info@litowave.hr)
  to_email text,
  payload jsonb not null default '{}',
  -- Isti ključ se ne šalje dvaput (npr. jedna potvrda po rezervaciji).
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  request_id bigint,
  sent_at timestamptz,
  resend_id text,
  error text
);

alter table public.email_outbox enable row level security;
-- Bez pravila: čita i piše samo baza (security definer) i funkcija sa service ključem.
revoke all on public.email_outbox from anon, authenticated;

create function public.queue_email(p_kind text, p_to text, p_payload jsonb, p_dedupe text default null)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_base text := public.vault_secret('welcome_email_url');
  v_url text := coalesce(public.vault_secret('notify_email_url'),
                         replace(v_base, '/welcome-email', '/notify-email'));
  v_secret text := public.vault_secret('welcome_email_secret');
  v_request bigint;
begin
  insert into public.email_outbox (kind, to_email, payload, dedupe_key)
  values (p_kind, lower(nullif(trim(coalesce(p_to, '')), '')), coalesce(p_payload, '{}'), p_dedupe)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    return null;
  end if;

  if v_url is not null and v_secret is not null
     and to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute $q$
      select net.http_post(
        url := $1,
        body := jsonb_build_object('id', $2),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-welcome-secret', $3)
      )
    $q$
    into v_request
    using v_url, v_id, v_secret;
    update public.email_outbox set request_id = v_request where id = v_id;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.queue_email(text, text, jsonb, text) from public, anon, authenticated;

-- Administrator: uz push i mail, za svaki zahtjev (i kad push nije uključen ni na jednom uređaju).
create or replace function public.queue_admin_push(p_business_id uuid, p_title text, p_body text)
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
  begin
    perform public.queue_email('admin', null,
      jsonb_build_object('title', p_title, 'body', p_body, 'business_id', p_business_id));
  exception when others then
    raise warning 'Mail administratoru nije u redu: %', sqlerrm;
  end;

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

-- Vlasnik: mail kad je objekt odobren.
create function public.businesses_approved_email() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if new.approved_at is not null and old.approved_at is null and not new.is_demo then
    select email into v_email from auth.users where id = new.owner_id;
    if v_email is not null then
      perform public.queue_email('business_approved', v_email,
        jsonb_build_object('business_id', new.id),
        'approved-' || new.id::text || '-' || extract(epoch from new.approved_at)::bigint::text);
    end if;
  end if;
  return null;
exception when others then
  raise warning 'Mail o odobrenju nije u redu za %: %', new.id, sqlerrm;
  return null;
end;
$$;

revoke execute on function public.businesses_approved_email() from public, anon, authenticated;

create trigger businesses_approved_email after update of approved_at on public.businesses
  for each row execute function public.businesses_approved_email();

-- Gost: potvrda rezervacije. Novi neobavezni p_locale (jezik karte) za jezik maila.
drop function public.request_reservation(uuid, date, text, text, boolean, uuid[], integer, uuid, text, text, date[]);

create function public.request_reservation(
  p_item_type_id uuid,
  p_date date,
  p_customer_name text,
  p_customer_phone text default null,
  p_accepted_terms boolean default false,
  p_unit_ids uuid[] default null,
  p_quantity integer default 1,
  p_slot_id uuid default null,
  p_email text default null,
  p_note text default null,
  p_dates date[] default null,
  p_locale text default null
)
returns table (group_id uuid, public_token text, unit_labels text[], hold_until timestamptz, note text)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  t public.item_types;
  biz public.businesses;
  v_slot public.item_type_slots;
  v_avail record;
  v_phone text := nullif(public.normalize_phone(coalesce(p_customer_phone, '')), '');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_dates date[];
  v_day date;
  v_group uuid := gen_random_uuid();
  v_token text := encode(extensions.gen_random_bytes(18), 'hex');
  v_range tstzrange;
  v_units uuid[];
  v_all_units uuid[] := '{}';
  v_labels text[];
  v_hold timestamptz;
  v_first_hold timestamptz;
  v_unit uuid;
begin
  if not coalesce(p_accepted_terms, false) then
    raise exception 'Potvrdite da razumijete uvjete rezervacije';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2
     or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then
    raise exception 'Upišite ime i e-mail';
  end if;
  if v_phone is null or length(v_phone) < 8 then
    raise exception 'Broj mobitela nije ispravan';
  end if;
  if v_note is not null and length(v_note) > 500 then
    raise exception 'Napomena može imati najviše 500 znakova';
  end if;

  select array_agg(d order by d) into v_dates
  from (select distinct d from unnest(coalesce(p_dates, array[p_date])) d where d is not null) x;
  if coalesce(cardinality(v_dates), 0) = 0 then
    raise exception 'Odaberite dan';
  end if;
  if cardinality(v_dates) > 14 then
    raise exception 'Najviše 14 dana u jednoj rezervaciji';
  end if;

  select * into t from public.item_types where id = p_item_type_id and archived_at is null;
  select * into biz from public.businesses where id = t.business_id;

  if t.id is null or not t.reservable or not biz.reservations_enabled
     or not public.business_is_listed(biz.is_published, biz.approved_at, biz.is_demo, biz.subscription_until) then
    raise exception 'Ovaj objekt ne prima rezervacije';
  end if;

  if p_slot_id is not null then
    select * into v_slot from public.item_type_slots
    where id = p_slot_id and item_type_id = t.id and archived_at is null;
    if v_slot.id is null or not v_slot.reservable then
      raise exception 'Taj dio dana ne može se rezervirati';
    end if;
  elsif exists (select 1 from public.item_type_slots where item_type_id = t.id and archived_at is null) then
    raise exception 'Odaberite dio dana';
  end if;

  if v_phone is not null and exists (
    select 1 from public.blocked_phones where business_id = biz.id and phone = v_phone
  ) then
    raise exception 'Rezervacija s ovim brojem nije moguća. Javite se objektu telefonom.';
  end if;

  if t.assignment_mode = 'guest_choice' then
    if p_unit_ids is null or cardinality(p_unit_ids) = 0 then
      raise exception 'Odaberite mjesto';
    end if;
    if cardinality(p_unit_ids) > 10 then
      raise exception 'Najviše 10 mjesta po rezervaciji';
    end if;
  elsif p_quantity is null or p_quantity < 1 or p_quantity > 10 then
    raise exception 'Količina mora biti između 1 i 10';
  end if;

  perform public.release_expired_reservations();

  foreach v_day in array v_dates loop
    select * into v_avail from public.reservation_availability(t.id, v_day, p_slot_id);
    if v_avail.state = 'not_yet_open' then
      raise exception 'Rezervacije za % otvaraju se %', to_char(v_day, 'DD.MM.'),
        to_char(v_avail.opens_at at time zone 'Europe/Zagreb', 'DD.MM. "u" HH24:MI');
    elsif v_avail.state <> 'open' then
      raise exception 'Za % rezervacije su zatvorene, dođite izravno', to_char(v_day, 'DD.MM.');
    end if;
    -- Rok dolaska je već prošao (rezervacija bi odmah istekla).
    if v_avail.hold_until is not null and v_avail.hold_until <= now() then
      raise exception 'Za % rezervacije su zatvorene, dođite izravno', to_char(v_day, 'DD.MM.');
    end if;

    if exists (
      select 1 from public.bookings
      where business_id = biz.id and service_date = v_day and status = 'reserved'
        and source = 'tourist_app'
        and ((v_phone is not null and public.normalize_phone(customer_phone) = v_phone)
             or lower(customer_email) = v_email)
    ) then
      raise exception 'Već imate rezervaciju za %', to_char(v_day, 'DD.MM.');
    end if;

    v_range := coalesce(
      public.slot_range(p_slot_id, v_day),
      tstzrange(public.local_midnight(v_day), public.local_midnight(v_day + 1), '[)')
    );

    if t.assignment_mode = 'guest_choice' then
      select array_agg(u.id order by u.position) into v_units
      from public.units u
      where u.id = any (p_unit_ids) and u.item_type_id = t.id and u.is_active;
      if coalesce(cardinality(v_units), 0) <> cardinality(p_unit_ids) then
        raise exception 'Odabrano mjesto ne postoji';
      end if;
    else
      select array_agg(id order by position) into v_units
      from (
        select u.id, u.position
        from public.units u
        where u.item_type_id = t.id and u.is_active
          and not exists (
            select 1 from public.bookings bk
            where bk.unit_id = u.id and bk.status in ('reserved', 'sold') and bk.period && v_range
          )
        order by u.position
        limit p_quantity
        for update skip locked
      ) free;
      if coalesce(cardinality(v_units), 0) < p_quantity then
        raise exception 'Nema dovoljno slobodnih mjesta za %', to_char(v_day, 'DD.MM.');
      end if;
    end if;

    begin
      foreach v_unit in array v_units loop
        insert into public.bookings (unit_id, service_date, slot_id, status, source,
                                     customer_name, customer_phone, customer_email, note,
                                     group_id, public_token, created_by)
        values (v_unit, v_day, p_slot_id, 'reserved', 'tourist_app',
                trim(p_customer_name), nullif(trim(coalesce(p_customer_phone, '')), ''), v_email, v_note,
                v_group, v_token, null)
        returning hold_until into v_hold;
        v_first_hold := coalesce(v_first_hold, v_hold);
      end loop;
    exception when exclusion_violation then
      raise exception 'Odabrano mjesto je upravo zauzeto za %, odaberite drugo', to_char(v_day, 'DD.MM.');
    end;
    v_all_units := v_all_units || v_units;
  end loop;

  select array_agg(distinct u.label) into v_labels
  from public.units u where u.id = any (v_all_units);

  -- Potvrda gostu na e-mail (funkcija notify-email). Ne smije srušiti rezervaciju.
  begin
    perform public.queue_email('reservation_guest', v_email,
      jsonb_build_object('token', v_token,
        'locale', case when p_locale in ('hr', 'en', 'de', 'it') then p_locale else 'en' end),
      'reservation-' || v_group::text);
  exception when others then
    raise warning 'Potvrda rezervacije nije u redu: %', sqlerrm;
  end;

  return query select v_group, v_token, v_labels, v_first_hold, biz.reservation_note;
end;
$$;


revoke execute on function public.request_reservation(uuid, date, text, text, boolean, uuid[], integer, uuid, text, text, date[], text) from public;
grant execute on function public.request_reservation(uuid, date, text, text, boolean, uuid[], integer, uuid, text, text, date[], text) to anon, authenticated;
