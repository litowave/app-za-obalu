-- Uloga voditelja (odluka 3. 12. 2026.), između vlasnika i djelatnika.
-- Nova vrijednost enuma mora biti spremljena prije nego što je koriste funkcije i pravila,
-- zato je u zasebnoj migraciji.
alter type public.member_role add value if not exists 'manager' before 'staff';
