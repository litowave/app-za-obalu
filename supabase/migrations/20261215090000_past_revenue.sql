-- Prošle sezone: dnevni iznosi iz vremena prije aplikacije (bilježnica, Excel, fotografija).
-- Bez ograničenja godina. Vode se odvojeno od prometa zabilježenog u aplikaciji, jer nemaju
-- predmete, način plaćanja ni rezervacije, samo dan i iznos. Unose ih vlasnik i voditelj.

create table public.past_revenue (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null check (day >= date '1980-01-01'),
  -- Neobavezno: na što se iznos odnosi (npr. "Cabane"). Prazno = cijeli objekt.
  category text not null default '' check (length(category) <= 40),
  amount_cents bigint not null check (amount_cents >= 0 and amount_cents < 10000000000),
  source text not null default 'manual' check (source in ('manual', 'import', 'photo')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (business_id, day, category)
);

alter table public.past_revenue enable row level security;

create policy past_revenue_select on public.past_revenue
  for select to authenticated using (public.is_business_manager(business_id));

-- Upisuje se samo kroz funkcije ispod (provjera dana i uloge na jednom mjestu).
grant select on public.past_revenue to authenticated;

/**
 * Sprema dane za jedan objekt i kategoriju. p_days je niz {"day": "2024-07-01", "amount_cents": 12000};
 * amount_cents null briše taj dan. Postojeći dan se prepisuje. Vraća broj spremljenih dana.
 */
create or replace function public.save_past_revenue(
  p_business_id uuid,
  p_days jsonb,
  p_category text default '',
  p_source text default 'manual'
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Zagreb')::date;
  v_cat text := coalesce(btrim(p_category), '');
  v_saved int := 0;
  r record;
begin
  if not public.is_business_manager(p_business_id) then
    raise exception 'Prošle sezone unosi samo vlasnik ili voditelj' using errcode = '42501';
  end if;
  if jsonb_typeof(p_days) <> 'array' then
    raise exception 'Neispravan popis dana' using errcode = '22023';
  end if;
  if jsonb_array_length(p_days) > 5000 then
    raise exception 'Najviše 5000 dana odjednom' using errcode = '22023';
  end if;

  for r in
    select (e->>'day')::date as day, (e->>'amount_cents')::bigint as amount
    from jsonb_array_elements(p_days) e
  loop
    if r.day is null then
      raise exception 'Dan nije upisan' using errcode = '22023';
    end if;
    if r.day >= v_today then
      raise exception 'Dan % nije prošao. Ovdje se unose samo prošli dani.', to_char(r.day, 'DD.MM.YYYY')
        using errcode = '22023';
    end if;
    if r.amount is null then
      delete from public.past_revenue
      where business_id = p_business_id and day = r.day and category = v_cat;
    else
      insert into public.past_revenue (business_id, day, category, amount_cents, source)
      values (p_business_id, r.day, v_cat, r.amount, p_source)
      on conflict (business_id, day, category) do update
        set amount_cents = excluded.amount_cents, source = excluded.source,
            created_by = auth.uid(), updated_at = now();
      v_saved := v_saved + 1;
    end if;
  end loop;
  return v_saved;
end $$;

/** Briše cijelu godinu (npr. pogrešan uvoz). p_category null = sve kategorije te godine. */
create or replace function public.delete_past_year(
  p_business_id uuid,
  p_year int,
  p_category text default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  if not public.is_business_manager(p_business_id) then
    raise exception 'Prošle sezone briše samo vlasnik ili voditelj' using errcode = '42501';
  end if;
  delete from public.past_revenue
  where business_id = p_business_id
    and day >= make_date(p_year, 1, 1) and day < make_date(p_year + 1, 1, 1)
    and (p_category is null or category = btrim(p_category));
  get diagnostics v_count = row_count;
  return v_count;
end $$;

/**
 * Prihod za izvještaje: zabilježeno u aplikaciji i uneseno za prošle sezone, odvojeno.
 * Vidljivo samo vlasniku i voditelju (report_daily i past_revenue to same provjeravaju).
 * Po mjesecima za sve godine (malo redaka i za 40 godina), a po danima za jedan mjesec.
 */
create or replace function public.revenue_by_month(p_business_id uuid)
returns table (year int, month int, recorded_cents bigint, past_cents bigint, days int)
language sql stable security invoker set search_path = public as $$
  select extract(year from x.day)::int, extract(month from x.day)::int,
         sum(x.rec)::bigint, sum(x.past)::bigint, count(distinct x.day)::int
  from (
    select d.day, d.revenue_cents as rec, 0::bigint as past
    from public.report_daily d where d.business_id = p_business_id and d.revenue_cents > 0
    union all
    select p.day, 0, p.amount_cents
    from public.past_revenue p where p.business_id = p_business_id
  ) x
  group by 1, 2
  order by 1, 2
$$;

create or replace function public.revenue_by_day(p_business_id uuid, p_month int)
returns table (day date, recorded_cents bigint, past_cents bigint)
language sql stable security invoker set search_path = public as $$
  select x.day, sum(x.rec)::bigint, sum(x.past)::bigint
  from (
    select d.day, d.revenue_cents as rec, 0::bigint as past
    from public.report_daily d
    where d.business_id = p_business_id and extract(month from d.day) = p_month
    union all
    select p.day, 0, p.amount_cents
    from public.past_revenue p
    where p.business_id = p_business_id and extract(month from p.day) = p_month
  ) x
  group by x.day
  order by x.day
$$;

revoke all on function public.save_past_revenue(uuid, jsonb, text, text) from public, anon;
revoke all on function public.delete_past_year(uuid, int, text) from public, anon;
revoke all on function public.revenue_by_month(uuid) from public, anon;
revoke all on function public.revenue_by_day(uuid, int) from public, anon;
grant execute on function public.save_past_revenue(uuid, jsonb, text, text) to authenticated;
grant execute on function public.delete_past_year(uuid, int, text) to authenticated;
grant execute on function public.revenue_by_month(uuid) to authenticated;
grant execute on function public.revenue_by_day(uuid, int) to authenticated;

-- Demo objekt dobiva tri prethodne sezone, da se usporedba godina vidi odmah.
create or replace function public.demo_past_revenue() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Zagreb')::date;
  v_year int := extract(year from v_today)::int - case when extract(month from v_today) >= 10 then 0 else 1 end;
begin
  if not new.is_demo then
    return new;
  end if;
  insert into public.past_revenue (business_id, day, amount_cents, source, created_by)
  select new.id, d.day,
    (100 * round(
      (case extract(month from d.day)::int when 5 then 1050 when 6 then 1400 when 7 then 2200
                                           when 8 then 2300 else 1200 end)
      * (case when extract(isodow from d.day) >= 6 then 1.1 else 1 end)
      * (1 - 0.07 * (v_year - y.y))
      * (0.85 + random() * 0.3)))::bigint,
    'manual', new.owner_id
  from generate_series(v_year - 3, v_year - 1) y(y)
  cross join lateral generate_series(make_date(y.y, 5, 15), make_date(y.y, 9, 30), interval '1 day') g(ts)
  cross join lateral (select g.ts::date as day) d;
  return new;
end $$;

create trigger businesses_demo_past_revenue
  after insert on public.businesses
  for each row when (new.is_demo) execute function public.demo_past_revenue();

-- Čitanje fotografija bilježnice (funkcija read-notebook): bilježi potrošnju i ograničava
-- broj stranica po objektu dnevno, da trošak ne pobjegne. Upisuje samo funkcija (service role).
create table public.ai_reads (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index ai_reads_business_day on public.ai_reads (business_id, created_at);
alter table public.ai_reads enable row level security;
create policy ai_reads_admin on public.ai_reads
  for select to authenticated using (public.is_platform_admin());
grant select on public.ai_reads to authenticated;

-- Promjena oznaka postojećeg predmeta: brojevi (1, 2, 3) ili slova (A, B, C).
-- Prepisuje i ručno preimenovane oznake. Povijest prodaje ostaje vezana uz komad, ne uz oznaku.
create or replace function public.relabel_units(p_item_type_id uuid, p_style public.label_style)
returns void
language plpgsql security definer set search_path = public as $$
declare t public.item_types;
begin
  select * into t from public.item_types where id = p_item_type_id;
  if not found or not public.is_business_manager(t.business_id) then
    raise exception 'Oznake mijenja samo vlasnik ili voditelj' using errcode = '42501';
  end if;
  update public.item_types set label_style = p_style where id = p_item_type_id;
  -- Dva koraka, da nove oznake ne udare u stare (jedinstvena oznaka po predmetu).
  update public.units set label = '~' || position::text where item_type_id = p_item_type_id;
  update public.units set label = public.unit_label(p_style, position, t.label_prefix)
  where item_type_id = p_item_type_id;
end $$;
revoke all on function public.relabel_units(uuid, public.label_style) from public, anon;
grant execute on function public.relabel_units(uuid, public.label_style) to authenticated;

-- Prijevodi tekstova koje iznajmljivači sami upišu (opis, napomena za rezervacije, nazivi i
-- opisi predmeta, dijelovi dana) na jezike karte. Ključ je izvorni tekst, pa se isti tekst
-- prevodi samo jednom. Puni ga funkcija translate-business, a čitaju svi (tekstovi su javni).
create table public.text_translations (
  source text not null check (length(source) between 1 and 4000),
  locale text not null check (locale in ('en', 'de', 'it')),
  text text not null,
  created_at timestamptz not null default now(),
  primary key (source, locale)
);
alter table public.text_translations enable row level security;
create policy text_translations_read on public.text_translations
  for select to anon, authenticated using (true);
grant select on public.text_translations to anon, authenticated;

-- Koliko je komada koji se rezerviraju trenutno slobodno ("još 9 slobodnih" na karti).
-- Samo za javne objekte i samo ako je iznajmljivač danas već nešto označio, inače null
-- (ne smijemo reći da je sve slobodno kad nitko ne bilježi).
create or replace function public.business_free_units(p_business_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.business_crowd_level(b.id) = 'no_data' then null else (
    select count(*)::int from public.units u
    join public.item_types t on t.id = u.item_type_id
    where u.business_id = b.id and u.is_active and t.archived_at is null and t.reservable
      and not exists (
        select 1 from public.bookings bk
        where bk.unit_id = u.id and bk.period @> now() and public.is_active_booking(bk)
      )
  ) end
  from public.businesses b
  where b.id = p_business_id
    and public.business_is_listed(b.is_published, b.approved_at, b.is_demo, b.subscription_until)
    and exists (select 1 from public.item_types t where t.business_id = b.id and t.reservable and t.archived_at is null)
$$;
revoke all on function public.business_free_units(uuid) from public;
grant execute on function public.business_free_units(uuid) to anon, authenticated;
