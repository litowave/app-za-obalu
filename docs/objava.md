# Objava: Lito na pravim adresama

Cilj: turisti na `map.litowave.hr` (i `map.litowave.com`), iznajmljivači i djelatnici na `app.litowave.hr`, baza na Supabaseu. Na `litowave.hr` ostaje postojeća stranica Lito Wave na Kuhadinom hostingu, zajedno s e-poštom.

Treba oko sat vremena, u jednom komadu ili po koracima. Sve je besplatno do prvih stvarnih korisnika (Supabase Free, Vercel Hobby). Upiši na papir ili u bilješke ono što piše **zapiši**, trebat će kasnije.

---

## Korak 1. Supabase projekt (10 min)

1. Otvori [supabase.com/dashboard](https://supabase.com/dashboard) i prijavi se s GitHubom.
2. Klikni **New project**.
   - Name: `Lito`
   - Database password: klikni **Generate a password**, pa **zapiši** lozinku.
   - Region: **Central EU (Frankfurt)**
   - Klikni **Create new project** i pričekaj dvije minute.
3. Lijevo dolje **Project Settings > General**: **zapiši** *Project ID* (20 malih slova, npr. `abcdefghijklmnopqrst`).
4. **Project Settings > API Keys**: **zapiši** *Publishable key* (počinje sa `sb_publishable_`; ako ga nema, *anon public* ključ).
5. Adresa projekta je `https://<Project ID>.supabase.co`. **Zapiši** je.

## Korak 2. Supabase u GitHubu (5 min)

Tako se baza sama ažurira svaki put kad spojimo promjenu.

1. Otvori [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens), klikni **Generate new token**, ime `GitHub`, pa kopiraj token (vidi se samo jednom).
2. Otvori [github.com/litowave/app-za-obalu/settings/secrets/actions](https://github.com/litowave/app-za-obalu/settings/secrets/actions).
3. Klikni **New repository secret** tri puta i upiši:

| Name | Secret |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | token iz točke 1 |
| `SUPABASE_PROJECT_REF` | Project ID iz koraka 1 |
| `SUPABASE_DB_PASSWORD` | lozinka baze iz koraka 1 |

4. Otvori [Actions > Supabase](https://github.com/litowave/app-za-obalu/actions/workflows/supabase.yml), klikni **Run workflow**, pa zeleni **Run workflow**. Za minutu-dvije mora biti zelena kvačica. Tada je baza napravljena.
5. Otvori [Actions > Ključevi za obavijesti](https://github.com/litowave/app-za-obalu/actions/workflows/push-kljucevi.yml), **Run workflow**, pa **Run workflow**. Kad završi, klikni na taj pokrenuti posao: na dnu stranice piše **Javni ključ za obavijesti**. **Zapiši** ga (dugi niz slova i brojki).

## Korak 3. Supabase prijava (5 min)

U Supabaseu, lijevo **Authentication**:

1. **Sign In / Providers**:
   - **Email**: uključeno (zadano je).
   - **Allow anonymous sign-ins**: uključi. Treba za gumb "Isprobaj bez registracije".
2. **URL Configuration**:
   - Site URL: `https://app.litowave.hr`
   - Redirect URLs, **Add URL** za svaku:
     - `https://app.litowave.hr/**`
     - `https://map.litowave.hr/**`

## Korak 4. Vercel, stranica za turiste (10 min)

1. Otvori [vercel.com/signup](https://vercel.com/signup) i prijavi se s GitHubom (plan **Hobby**).
2. **Add New... > Project**, pored `app-za-obalu` klikni **Import**. Ako repozitorij nije na popisu, klikni **Adjust GitHub App Permissions** i dopusti mu `app-za-obalu`.
3. Project Name: `lito-web`
4. Root Directory: klikni **Edit**, odaberi `apps/web`, **Continue**.
5. **Environment Variables**, dodaj dvije:

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | adresa projekta iz koraka 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | publishable key iz koraka 1 |

6. **Deploy**. Kad završi, otvara se adresa oblika `lito-web.vercel.app`, s kartom.

## Korak 5. Vercel, aplikacija za iznajmljivače (5 min)

1. Opet **Add New... > Project**, isti `app-za-obalu`, **Import**.
2. Project Name: `lito-app`
3. Root Directory: `apps/renter`. Ostale postavke Vercel uzima iz repozitorija, ne mijenjaj ih.
4. **Environment Variables**, dodaj tri:

| Key | Value |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | adresa projekta iz koraka 1 |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | publishable key iz koraka 1 |
| `EXPO_PUBLIC_VAPID_PUBLIC_KEY` | javni ključ iz koraka 2 |

5. **Deploy**. Otvori `lito-app.vercel.app`: mora se pojaviti prijava.

## Korak 6. Domene u Vercelu (5 min)

1. Projekt `lito-web` > **Settings > Domains** > **Add Existing**: `map.litowave.hr` i `map.litowave.com`, Production. Kod `map.litowave.com` odaberi **Redirect to** `map.litowave.hr`. Glavne domene `litowave.hr` i `litowave.com` **ne** dodaji u Vercel, na njima je stranica Lito Wave.
2. Projekt `lito-app` > **Settings > Domains**. Dodaj `app.litowave.hr`. Dodaj i `app.litowave.com` i kod nje odaberi **Redirect to** `app.litowave.hr`.
3. Vercel kod svake domene pokaže crveno *Invalid Configuration* i zapis koji treba upisati. To je sljedeći korak.

## Korak 7. DNS na Kuhadi (10 min)

1. Prijavi se na [kuhada.com](https://www.kuhada.com), otvori **Moje domene**, pa `litowave.hr` i **DNS zapisi** (ili **Upravljanje DNS-om**).
2. Dodaj dva nova CNAME zapisa. Vrijednost je ona koju Vercel pokaže kod domene u koraku 6 (oblika `xxxxxxxx.vercel-dns-017.com.`).

| Vrsta | Ime (host) | Vrijednost |
|---|---|---|
| CNAME | `app` | vrijednost iz Vercela |
| CNAME | `map` | vrijednost iz Vercela |

3. Postojeće zapise **ne diraj**: A zapis na `@` vodi na stranicu Lito Wave, a `mail`, `webmail`, MX i TXT služe za e-poštu.
4. Isto ponovi za `litowave.com`.
5. Pričekaj 10 do 60 minuta. U Vercelu domene postanu zelene, a Vercel sam napravi HTTPS.

## Korak 8. Prijava Googleom (15 min)

Upute su u [prijava-google-apple.md](prijava-google-apple.md), dio 1. Apple preskoči.

## Korak 9. Ti kao administrator (2 min)

1. Otvori `https://app.litowave.hr` i registriraj se svojim e-mailom (ili Googleom).
2. U Supabaseu lijevo **SQL Editor**, zalijepi ovo (sa svojim e-mailom) i klikni **Run**:

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'tvoj@email.hr';
```

Tako odobravaš objekte za kartu.

## Korak 10. Proba na mobitelu

1. Na mobitelu otvori `app.litowave.hr` i dodaj na početni zaslon (Android: izbornik, **Instaliraj aplikaciju**; iPhone: Safari, **Dijeli**, **Dodaj na početni zaslon**).
2. Otvori Lito s početnog zaslona, napravi objekt, u **Postavkama** uključi rezervacije i **Obavijesti**.
3. Kao administrator odobri objekt za kartu.
4. Na drugom mobitelu ili računalu otvori `map.litowave.hr`, nađi objekt i rezerviraj. Na prvom mobitelu mora stići obavijest.

## Korak 11. Mail dobrodošlice (5 min)

Svaki novi iznajmljivač, Googleom ili e-mailom, jednom dobije mail od „Lito“ <prijava@litowave.hr> s koracima za prvi objekt. Djelatnici i probni računi ga ne dobivaju.

1. U Resendu otvori [resend.com/api-keys](https://resend.com/api-keys), **Create API key**, ime `Lito dobrodošlica`, Permission **Sending access**, Domain `litowave.hr`, **Add**. Kopiraj ključ (počinje s `re_`, vidi se samo jednom).
2. Otvori [github.com/litowave/app-za-obalu/settings/secrets/actions](https://github.com/litowave/app-za-obalu/settings/secrets/actions), **New repository secret**, Name `RESEND_API_KEY`, Secret: ključ iz točke 1, **Add secret**.
3. Otvori [Actions > Mail dobrodošlice](https://github.com/litowave/app-za-obalu/actions/workflows/mail-dobrodoslice.yml), **Run workflow**, pa zeleni **Run workflow**. Za minutu mora biti zelena kvačica.

Poslani mailovi su u bazi u tablici `welcome_emails` (stupac `sent_at`, a ako nije prošlo, razlog u `error`) i u Resendu pod **Emails**.

---

## Kasnije, prije sezone

- **Supabase Pro** (25 USD mjesečno) kad krenu pravi korisnici: dnevne sigurnosne kopije i projekt se ne gasi nakon tjedan dana bez prometa.
