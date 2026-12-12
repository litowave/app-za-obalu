-- Jedan QR kod za sve smještaje (12. 12. 2026.): map.litowave.hr/q/lito.
-- Vodi na kartu, gost sam bira "Moja lokacija". Stari kodovi po smještaju i dalje rade.
insert into public.qr_codes (code, kind, name)
values ('lito', 'public_place', 'Lito, jedan kod za sve')
on conflict (code) do nothing;
