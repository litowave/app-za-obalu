/**
 * Uvjeti korištenja i izjava o privatnosti za kartu (map.litowave.hr) i aplikaciju za
 * iznajmljivače (app.litowave.hr). Jedan izvor za obje aplikacije i sve jezike.
 *
 * Podatke o obrtu upisuje Branimira u OPERATOR. Polje koje je null ne prikazuje se.
 */

export type LegalLocale = "hr" | "en" | "de" | "it";
export type LegalDoc = "terms" | "privacy";

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalText {
  title: string;
  updated: string;
  sections: LegalSection[];
}

export const OPERATOR = {
  name: "LITO",
  owner: null as string | null,
  oib: null as string | null,
  address: null as string | null,
  email: null as string | null,
};

export const LEGAL_UPDATED = "2026-12-05";

/** Odlomak o podacima iznajmljivača, isti u uvjetima i u izjavi o privatnosti. */
const OWNER_DATA: Record<LegalLocale, string[]> = {
  hr: [
    "Podaci o prodaji, rezervacijama, blagajni i izvještajima pripadaju iznajmljivaču. Lito im ne pristupa, ne pregledava ih i ne koristi ih, osim zbirno i bez podataka po kojima se može prepoznati pojedini objekt, ili uz izričit pristanak iznajmljivača, ili kada to traži zakon. Tehnički pristup bazi koristi se samo za održavanje i otklanjanje kvarova.",
  ],
  en: [
    "Sales, reservation, cash register and report data belong to the business. Lito does not access, view or use this data, except in aggregate form without anything that could identify an individual business, with the business's explicit consent, or where required by law. Technical access to the database is used only for maintenance and fixing faults.",
  ],
  de: [
    "Daten zu Verkäufen, Reservierungen, Kasse und Berichten gehören dem Vermieter. Lito greift nicht darauf zu, sieht sie nicht ein und nutzt sie nicht, außer zusammengefasst und ohne Angaben, durch die ein einzelner Betrieb erkennbar wäre, mit ausdrücklicher Zustimmung des Vermieters oder wenn das Gesetz es verlangt. Technischer Zugriff auf die Datenbank dient nur der Wartung und Fehlerbehebung.",
  ],
  it: [
    "I dati su vendite, prenotazioni, cassa e report appartengono al noleggiatore. Lito non vi accede, non li consulta e non li utilizza, salvo in forma aggregata e senza elementi che permettano di riconoscere la singola attività, con il consenso esplicito del noleggiatore o quando lo richiede la legge. L'accesso tecnico al database serve solo per la manutenzione e la risoluzione dei guasti.",
  ],
};

function operatorLine(locale: LegalLocale): string {
  const label = {
    hr: { owner: "vl.", oib: "OIB", contact: "kontakt" },
    en: { owner: "owner", oib: "OIB (tax no.)", contact: "contact" },
    de: { owner: "Inhaberin", oib: "OIB (Steuernr.)", contact: "Kontakt" },
    it: { owner: "titolare", oib: "OIB (cod. fiscale)", contact: "contatto" },
  }[locale];
  return [
    OPERATOR.name,
    OPERATOR.owner ? `${label.owner} ${OPERATOR.owner}` : null,
    OPERATOR.oib ? `${label.oib} ${OPERATOR.oib}` : null,
    OPERATOR.address,
    OPERATOR.email ? `${label.contact}: ${OPERATOR.email}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

const TERMS: Record<LegalLocale, () => LegalText> = {
  hr: () => ({
    title: "Uvjeti korištenja",
    updated: "Vrijedi od 5. prosinca 2026.",
    sections: [
      {
        heading: "Tko smo",
        paragraphs: [
          `Lito je usluga obrta ${operatorLine("hr")}. Čine je karta za goste (map.litowave.hr) i aplikacija za iznajmljivače (app.litowave.hr).`,
        ],
      },
      {
        heading: "Karta za goste",
        paragraphs: [
          "Karta je besplatna i radi bez prijave. Ponudu, cijene, radno vrijeme i opise upisuju iznajmljivači i oni odgovaraju za njihovu točnost. Gužva je procjena prema onome što objekt bilježi tijekom dana, a ne točan broj ljudi.",
          "Uslugu (ležaljku, cabanu, najam opreme i slično) pruža iznajmljivač, a ne Lito. Za samu uslugu, njezinu kvalitetu i naplatu odgovoran je iznajmljivač.",
        ],
      },
      {
        heading: "Rezervacije",
        paragraphs: [
          "Rezervirati se može samo kod objekata koji to nude. Rezervacija se ne plaća unaprijed, plaća se na licu mjesta.",
          "Ako objekt ima rok dolaska, rezervacija se sama poništava kad rok prođe, a mjesto se oslobađa za druge goste. Ako ne dolazite, rezervaciju otkažite preko poveznice koju dobijete nakon rezervacije.",
          "Objekt može odbiti rezervaciju s broja mobitela koji je prije rezervirao, a nije dolazio.",
        ],
      },
      {
        heading: "Aplikacija za iznajmljivače",
        paragraphs: [
          "Za aplikaciju je potreban račun. Iznajmljivač odgovara za točnost podataka o objektu i obrtu, za čuvanje svoje prijave te za voditelje i djelatnike koje pozove u objekt.",
          "Prije objave na karti provjeravamo podatke o obrtu. Objekt možemo odbiti ili maknuti s karte ako podaci nisu točni, ako ponuda krši zakon ili ako se aplikacija zloupotrebljava. O tome iznajmljivača obavještavamo.",
        ],
      },
      {
        heading: "Paketi i plaćanje",
        paragraphs: [
          "Objava na karti je besplatna. Paketi s bilježenjem prometa, rezervacijama i izvještajima plaćaju se po sezoni prema cjeniku u aplikaciji (Postavke, Paket). Plaćanje se ne obavlja u aplikaciji, za svaku uplatu izdajemo račun.",
        ],
      },
      {
        heading: "Podaci iznajmljivača",
        paragraphs: [
          ...OWNER_DATA.hr,
          "Iznajmljivač može svoje izvještaje u svakom trenutku izvesti u Excel ili PDF. Kad prestane koristiti aplikaciju, može tražiti da njegove podatke obrišemo.",
        ],
      },
      {
        heading: "Dostupnost i odgovornost",
        paragraphs: [
          "Trudimo se da karta i aplikacija rade stalno, a bilježnica radi i bez signala pa se podaci šalju čim se veza vrati. Ipak, ne možemo jamčiti rad bez prekida. Ne odgovaramo za štetu zbog prekida rada ili netočnih podataka koje su upisali iznajmljivači, osim ako je šteta nastala namjerno ili zbog krajnje nepažnje.",
        ],
      },
      {
        heading: "Izmjene i mjerodavno pravo",
        paragraphs: [
          "Uvjete možemo mijenjati. O bitnim izmjenama iznajmljivače obavještavamo u aplikaciji prije nego što počnu vrijediti.",
          "Primjenjuje se hrvatsko pravo, a za sporove je nadležan sud u Šibeniku. Time se ne ograničavaju prava koja potrošači imaju po propisima države u kojoj žive.",
        ],
      },
    ],
  }),
  en: () => ({
    title: "Terms of use",
    updated: "Effective from 5 December 2026.",
    sections: [
      {
        heading: "Who we are",
        paragraphs: [
          `Lito is a service of ${operatorLine("en")}, a sole trader registered in Croatia. It consists of the map for guests (map.litowave.hr) and the app for businesses (app.litowave.hr).`,
        ],
      },
      {
        heading: "The map for guests",
        paragraphs: [
          "The map is free and works without an account. Offers, prices, opening hours and descriptions are entered by the businesses, who are responsible for their accuracy. Crowd levels are an estimate based on what the business records during the day, not an exact head count.",
          "The service itself (sun lounger, cabana, equipment rental and so on) is provided by the business, not by Lito. The business is responsible for the service, its quality and payment.",
        ],
      },
      {
        heading: "Reservations",
        paragraphs: [
          "Reservations are possible only where the business offers them. Nothing is paid in advance, you pay on site.",
          "If the business sets an arrival time, the reservation is cancelled automatically once that time has passed and the place is released for other guests. If you are not coming, please cancel using the link you receive after reserving.",
          "A business may refuse reservations from a phone number that has previously reserved without showing up.",
        ],
      },
      {
        heading: "The app for businesses",
        paragraphs: [
          "The app requires an account. The business is responsible for the accuracy of its business details, for keeping its login safe, and for the managers and staff it invites.",
          "We check business registration details before a business appears on the map. We may refuse or remove a business from the map if its details are wrong, its offer breaks the law or the app is misused, and we will let the business know.",
        ],
      },
      {
        heading: "Plans and payment",
        paragraphs: [
          "Being on the map is free. Plans with sales tracking, reservations and reports are paid per season according to the price list in the app (Settings, Plan). Payment is not made in the app; we issue an invoice for every payment.",
        ],
      },
      {
        heading: "Business data",
        paragraphs: [
          ...OWNER_DATA.en,
          "A business can export its reports to Excel or PDF at any time. When it stops using the app, it can ask us to delete its data.",
        ],
      },
      {
        heading: "Availability and liability",
        paragraphs: [
          "We work to keep the map and app running at all times, and the notebook also works offline, sending data as soon as the connection returns. Even so, we cannot guarantee uninterrupted operation. We are not liable for damage caused by downtime or by inaccurate data entered by businesses, except where caused intentionally or by gross negligence.",
        ],
      },
      {
        heading: "Changes and governing law",
        paragraphs: [
          "We may change these terms. We will notify businesses in the app about significant changes before they take effect.",
          "Croatian law applies and the court in Šibenik has jurisdiction. This does not limit any rights consumers have under the laws of the country where they live.",
        ],
      },
    ],
  }),
  de: () => ({
    title: "Nutzungsbedingungen",
    updated: "Gültig ab 5. Dezember 2026.",
    sections: [
      {
        heading: "Wer wir sind",
        paragraphs: [
          `Lito ist ein Dienst von ${operatorLine("de")}, einem in Kroatien eingetragenen Einzelunternehmen. Dazu gehören die Karte für Gäste (map.litowave.hr) und die App für Vermieter (app.litowave.hr).`,
        ],
      },
      {
        heading: "Die Karte für Gäste",
        paragraphs: [
          "Die Karte ist kostenlos und funktioniert ohne Anmeldung. Angebote, Preise, Öffnungszeiten und Beschreibungen tragen die Vermieter ein und sind für deren Richtigkeit verantwortlich. Die Auslastung ist eine Schätzung anhand dessen, was der Betrieb im Laufe des Tages erfasst, keine genaue Personenzahl.",
          "Die Leistung selbst (Liege, Cabana, Verleih usw.) erbringt der Vermieter, nicht Lito. Für die Leistung, ihre Qualität und die Bezahlung ist der Vermieter verantwortlich.",
        ],
      },
      {
        heading: "Reservierungen",
        paragraphs: [
          "Reservieren kann man nur bei Betrieben, die das anbieten. Es wird nichts im Voraus bezahlt, bezahlt wird vor Ort.",
          "Hat der Betrieb eine Ankunftszeit festgelegt, verfällt die Reservierung danach automatisch und der Platz wird für andere Gäste frei. Wenn Sie nicht kommen, stornieren Sie bitte über den Link, den Sie nach der Reservierung erhalten.",
          "Ein Betrieb kann Reservierungen von einer Telefonnummer ablehnen, mit der zuvor reserviert wurde, ohne zu erscheinen.",
        ],
      },
      {
        heading: "Die App für Vermieter",
        paragraphs: [
          "Für die App ist ein Konto nötig. Der Vermieter ist verantwortlich für die Richtigkeit der Angaben zu Betrieb und Unternehmen, für den Schutz seiner Anmeldedaten sowie für die Leiter und Mitarbeiter, die er einlädt.",
          "Vor der Veröffentlichung auf der Karte prüfen wir die Unternehmensdaten. Wir können einen Betrieb ablehnen oder von der Karte nehmen, wenn die Angaben falsch sind, das Angebot gegen Gesetze verstößt oder die App missbraucht wird, und informieren den Vermieter darüber.",
        ],
      },
      {
        heading: "Pakete und Bezahlung",
        paragraphs: [
          "Die Veröffentlichung auf der Karte ist kostenlos. Pakete mit Umsatzerfassung, Reservierungen und Berichten werden pro Saison nach der Preisliste in der App bezahlt (Einstellungen, Paket). Bezahlt wird nicht in der App, für jede Zahlung stellen wir eine Rechnung aus.",
        ],
      },
      {
        heading: "Daten der Vermieter",
        paragraphs: [
          ...OWNER_DATA.de,
          "Der Vermieter kann seine Berichte jederzeit als Excel oder PDF exportieren. Wenn er die App nicht mehr nutzt, kann er die Löschung seiner Daten verlangen.",
        ],
      },
      {
        heading: "Verfügbarkeit und Haftung",
        paragraphs: [
          "Wir sorgen dafür, dass Karte und App ständig laufen, und das Notizbuch funktioniert auch offline und sendet die Daten, sobald die Verbindung zurück ist. Einen unterbrechungsfreien Betrieb können wir dennoch nicht garantieren. Wir haften nicht für Schäden durch Ausfälle oder durch falsche Angaben der Vermieter, außer bei Vorsatz oder grober Fahrlässigkeit.",
        ],
      },
      {
        heading: "Änderungen und anwendbares Recht",
        paragraphs: [
          "Wir können diese Bedingungen ändern. Über wesentliche Änderungen informieren wir die Vermieter in der App, bevor sie gelten.",
          "Es gilt kroatisches Recht, zuständig ist das Gericht in Šibenik. Rechte, die Verbraucher nach dem Recht ihres Wohnsitzlandes haben, bleiben unberührt.",
        ],
      },
    ],
  }),
  it: () => ({
    title: "Condizioni d'uso",
    updated: "In vigore dal 5 dicembre 2026.",
    sections: [
      {
        heading: "Chi siamo",
        paragraphs: [
          `Lito è un servizio di ${operatorLine("it")}, ditta individuale registrata in Croazia. Comprende la mappa per gli ospiti (map.litowave.hr) e l'app per i noleggiatori (app.litowave.hr).`,
        ],
      },
      {
        heading: "La mappa per gli ospiti",
        paragraphs: [
          "La mappa è gratuita e funziona senza registrazione. Offerte, prezzi, orari e descrizioni sono inseriti dai noleggiatori, che ne rispondono. L'affollamento è una stima basata su ciò che l'attività registra durante la giornata, non un conteggio esatto delle persone.",
          "Il servizio (lettino, cabana, noleggio attrezzatura e simili) è fornito dal noleggiatore, non da Lito. Del servizio, della sua qualità e del pagamento risponde il noleggiatore.",
        ],
      },
      {
        heading: "Prenotazioni",
        paragraphs: [
          "Si può prenotare solo presso le attività che lo offrono. Non si paga nulla in anticipo, si paga sul posto.",
          "Se l'attività ha un orario di arrivo, la prenotazione si annulla da sola quando l'orario è passato e il posto torna libero per altri ospiti. Se non venite, annullate la prenotazione dal link che ricevete dopo aver prenotato.",
          "Un'attività può rifiutare prenotazioni da un numero di telefono che in passato ha prenotato senza presentarsi.",
        ],
      },
      {
        heading: "L'app per i noleggiatori",
        paragraphs: [
          "Per l'app serve un account. Il noleggiatore risponde dell'esattezza dei dati sull'attività e sulla ditta, della custodia del proprio accesso e dei responsabili e collaboratori che invita.",
          "Prima della pubblicazione sulla mappa verifichiamo i dati della ditta. Possiamo rifiutare o togliere un'attività dalla mappa se i dati non sono corretti, se l'offerta viola la legge o se l'app viene usata in modo improprio, e ne informiamo il noleggiatore.",
        ],
      },
      {
        heading: "Pacchetti e pagamento",
        paragraphs: [
          "La presenza sulla mappa è gratuita. I pacchetti con registrazione degli incassi, prenotazioni e report si pagano a stagione secondo il listino nell'app (Impostazioni, Pacchetto). Il pagamento non avviene nell'app; per ogni pagamento emettiamo fattura.",
        ],
      },
      {
        heading: "Dati dei noleggiatori",
        paragraphs: [
          ...OWNER_DATA.it,
          "Il noleggiatore può esportare i propri report in Excel o PDF in qualsiasi momento. Quando smette di usare l'app, può chiederci di cancellare i suoi dati.",
        ],
      },
      {
        heading: "Disponibilità e responsabilità",
        paragraphs: [
          "Facciamo in modo che mappa e app funzionino sempre, e il quaderno funziona anche senza connessione, inviando i dati appena torna il segnale. Non possiamo però garantire un funzionamento senza interruzioni. Non rispondiamo dei danni dovuti a interruzioni o a dati inesatti inseriti dai noleggiatori, salvo dolo o colpa grave.",
        ],
      },
      {
        heading: "Modifiche e legge applicabile",
        paragraphs: [
          "Possiamo modificare queste condizioni. Delle modifiche importanti informiamo i noleggiatori nell'app prima che entrino in vigore.",
          "Si applica la legge croata e il foro competente è quello di Šibenik. Restano salvi i diritti che i consumatori hanno secondo la legge del paese in cui vivono.",
        ],
      },
    ],
  }),
};

const PRIVACY: Record<LegalLocale, () => LegalText> = {
  hr: () => ({
    title: "Izjava o privatnosti",
    updated: "Vrijedi od 5. prosinca 2026.",
    sections: [
      {
        heading: "Tko obrađuje podatke",
        paragraphs: [
          `Voditelj obrade je ${operatorLine("hr")}. Za rezervacije i prodaju u objektu voditelj obrade je i iznajmljivač, a Lito te podatke obrađuje za njega, kao izvršitelj obrade.`,
        ],
      },
      {
        heading: "Gosti na karti",
        paragraphs: [
          "Za pregled karte ne treba prijava i ne koristimo kolačiće za praćenje ni oglase. Vašu lokaciju preglednik koristi samo ako dodirnete Moja lokacija i dopustite to, a mi je ne spremamo.",
          "Kad skenirate QR kod, bilježimo samo da je kod skeniran i kojeg dana, bez ikakvih podataka o vama.",
        ],
      },
      {
        heading: "Rezervacije",
        paragraphs: [
          "Za rezervaciju upisujete ime i broj mobitela. Vidi ih objekt kod kojeg rezervirate, da vas može prepoznati i nazvati ako treba. Pravna osnova je izvršenje rezervacije koju ste zatražili.",
          "Ime i broj mobitela brišemo godinu dana nakon dana rezervacije. Zapis da je mjesto bilo zauzeto ostaje objektu za izvještaje, bez vaših podataka. Objekt može zadržati broj mobitela na popisu blokiranih ako se rezervacija zloupotrebljavala.",
        ],
      },
      {
        heading: "Iznajmljivači i njihovi djelatnici",
        paragraphs: [
          "Za račun spremamo e-mail i ime, a uz prijavu Googleom i ono što Google pošalje (ime i e-mail). Podatke o obrtu (naziv, OIB, adresa) koristimo za provjeru prije objave na karti i za račune.",
          "Ako uključite obavijesti, spremamo adresu za slanje obavijesti na vaš uređaj. Slike stranica bilježnice šalju se na automatsko čitanje i ne spremaju se, spremaju se samo iznosi koje potvrdite.",
          ...OWNER_DATA.hr,
        ],
      },
      {
        heading: "Kome se podaci prenose",
        paragraphs: [
          "Koristimo pouzdane pružatelje usluga: Supabase (baza podataka i prijava), Vercel (posluživanje stranica), Google (prijava, ako je odaberete), OpenFreeMap (karta) i Anthropic (čitanje slika bilježnice i prijevod opisa objekata). Neki od njih obrađuju podatke izvan EU-a, uz standardne ugovorne klauzule Europske komisije. Podatke ne prodajemo i ne dajemo za oglašavanje.",
        ],
      },
      {
        heading: "Vaša prava",
        paragraphs: [
          "Imate pravo tražiti uvid u svoje podatke, ispravak, brisanje, ograničenje obrade i prijenos podataka te prigovoriti obradi. Za rezervaciju se možete obratiti i izravno objektu.",
          "Ako smatrate da su vam prava povrijeđena, možete podnijeti prigovor Agenciji za zaštitu osobnih podataka (azop.hr).",
        ],
      },
    ],
  }),
  en: () => ({
    title: "Privacy notice",
    updated: "Effective from 5 December 2026.",
    sections: [
      {
        heading: "Who processes your data",
        paragraphs: [
          `The controller is ${operatorLine("en")}. For reservations and sales at a business, the business is also a controller, and Lito processes that data on its behalf as a processor.`,
        ],
      },
      {
        heading: "Guests on the map",
        paragraphs: [
          "Viewing the map needs no account, and we use no tracking cookies or ads. Your browser uses your location only if you tap My location and allow it, and we do not store it.",
          "When you scan a QR code, we record only that the code was scanned and on which day, with no data about you.",
        ],
      },
      {
        heading: "Reservations",
        paragraphs: [
          "To reserve, you enter your name and mobile number. The business you reserve with sees them so it can recognise you and call you if needed. The legal basis is carrying out the reservation you requested.",
          "We delete your name and number one year after the reservation date. A record that the place was taken stays with the business for its reports, without your details. A business may keep a number on its blocked list if reservations were misused.",
        ],
      },
      {
        heading: "Businesses and their staff",
        paragraphs: [
          "For an account we store your email and name, and with Google sign-in what Google sends us (name and email). Business registration details (name, OIB, address) are used for checks before appearing on the map and for invoices.",
          "If you turn on notifications, we store the address used to send them to your device. Photos of notebook pages are sent for automatic reading and are not stored; only the amounts you confirm are saved.",
          ...OWNER_DATA.en,
        ],
      },
      {
        heading: "Who we share data with",
        paragraphs: [
          "We use trusted service providers: Supabase (database and sign-in), Vercel (hosting), Google (sign-in, if you choose it), OpenFreeMap (map) and Anthropic (reading notebook photos and translating business descriptions). Some process data outside the EU under the European Commission's standard contractual clauses. We do not sell data or share it for advertising.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "You may request access to your data, correction, deletion, restriction of processing and data portability, and you may object to processing. For a reservation you can also contact the business directly.",
          "If you believe your rights have been violated, you can complain to the Croatian Personal Data Protection Agency (azop.hr) or the authority in your country.",
        ],
      },
    ],
  }),
  de: () => ({
    title: "Datenschutzerklärung",
    updated: "Gültig ab 5. Dezember 2026.",
    sections: [
      {
        heading: "Wer Ihre Daten verarbeitet",
        paragraphs: [
          `Verantwortlich ist ${operatorLine("de")}. Für Reservierungen und Verkäufe in einem Betrieb ist auch der Vermieter verantwortlich, und Lito verarbeitet diese Daten in seinem Auftrag als Auftragsverarbeiter.`,
        ],
      },
      {
        heading: "Gäste auf der Karte",
        paragraphs: [
          "Für die Karte ist keine Anmeldung nötig, und wir verwenden weder Tracking-Cookies noch Werbung. Ihren Standort nutzt der Browser nur, wenn Sie auf Mein Standort tippen und es erlauben, und wir speichern ihn nicht.",
          "Wenn Sie einen QR-Code scannen, erfassen wir nur, dass der Code gescannt wurde und an welchem Tag, ohne Daten über Sie.",
        ],
      },
      {
        heading: "Reservierungen",
        paragraphs: [
          "Für eine Reservierung geben Sie Namen und Handynummer an. Der Betrieb, bei dem Sie reservieren, sieht sie, um Sie zu erkennen und bei Bedarf anzurufen. Rechtsgrundlage ist die Durchführung der von Ihnen gewünschten Reservierung.",
          "Name und Nummer löschen wir ein Jahr nach dem Reservierungsdatum. Der Eintrag, dass der Platz belegt war, bleibt dem Betrieb für Berichte, ohne Ihre Daten. Ein Betrieb kann eine Nummer auf seiner Sperrliste behalten, wenn Reservierungen missbraucht wurden.",
        ],
      },
      {
        heading: "Vermieter und ihre Mitarbeiter",
        paragraphs: [
          "Für ein Konto speichern wir E-Mail und Namen, bei Anmeldung mit Google das, was Google übermittelt (Name und E-Mail). Unternehmensdaten (Name, OIB, Adresse) nutzen wir zur Prüfung vor der Veröffentlichung auf der Karte und für Rechnungen.",
          "Wenn Sie Benachrichtigungen einschalten, speichern wir die Adresse für den Versand an Ihr Gerät. Fotos von Notizbuchseiten werden zur automatischen Auswertung gesendet und nicht gespeichert, gespeichert werden nur die von Ihnen bestätigten Beträge.",
          ...OWNER_DATA.de,
        ],
      },
      {
        heading: "Weitergabe an Dienstleister",
        paragraphs: [
          "Wir nutzen zuverlässige Dienstleister: Supabase (Datenbank und Anmeldung), Vercel (Hosting), Google (Anmeldung, wenn Sie sie wählen), OpenFreeMap (Karte) und Anthropic (Auswertung von Notizbuchfotos und Übersetzung von Beschreibungen). Einige verarbeiten Daten außerhalb der EU auf Grundlage der Standardvertragsklauseln der Europäischen Kommission. Wir verkaufen keine Daten und geben sie nicht für Werbung weiter.",
        ],
      },
      {
        heading: "Ihre Rechte",
        paragraphs: [
          "Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit sowie auf Widerspruch gegen die Verarbeitung. Zu einer Reservierung können Sie sich auch direkt an den Betrieb wenden.",
          "Wenn Sie meinen, dass Ihre Rechte verletzt wurden, können Sie sich bei der kroatischen Datenschutzbehörde (azop.hr) oder der Behörde in Ihrem Land beschweren.",
        ],
      },
    ],
  }),
  it: () => ({
    title: "Informativa sulla privacy",
    updated: "In vigore dal 5 dicembre 2026.",
    sections: [
      {
        heading: "Chi tratta i dati",
        paragraphs: [
          `Il titolare del trattamento è ${operatorLine("it")}. Per prenotazioni e vendite presso un'attività è titolare anche il noleggiatore, e Lito tratta questi dati per suo conto come responsabile del trattamento.`,
        ],
      },
      {
        heading: "Ospiti sulla mappa",
        paragraphs: [
          "Per la mappa non serve registrarsi e non usiamo cookie di tracciamento né pubblicità. Il browser usa la vostra posizione solo se toccate La mia posizione e lo consentite, e noi non la salviamo.",
          "Quando scansionate un codice QR, registriamo solo che il codice è stato scansionato e in quale giorno, senza dati su di voi.",
        ],
      },
      {
        heading: "Prenotazioni",
        paragraphs: [
          "Per prenotare inserite nome e numero di cellulare. Li vede l'attività presso cui prenotate, per riconoscervi e chiamarvi se serve. La base giuridica è l'esecuzione della prenotazione che avete richiesto.",
          "Nome e numero vengono cancellati un anno dopo la data della prenotazione. Il dato che il posto era occupato resta all'attività per i report, senza i vostri dati. Un'attività può tenere un numero nell'elenco dei bloccati se le prenotazioni sono state usate in modo improprio.",
        ],
      },
      {
        heading: "Noleggiatori e collaboratori",
        paragraphs: [
          "Per l'account salviamo e-mail e nome, e con l'accesso Google ciò che Google ci invia (nome ed e-mail). I dati della ditta (nome, OIB, indirizzo) servono per la verifica prima della pubblicazione sulla mappa e per le fatture.",
          "Se attivate le notifiche, salviamo l'indirizzo per inviarle al vostro dispositivo. Le foto delle pagine del quaderno vengono inviate per la lettura automatica e non vengono salvate; si salvano solo gli importi che confermate.",
          ...OWNER_DATA.it,
        ],
      },
      {
        heading: "A chi trasmettiamo i dati",
        paragraphs: [
          "Usiamo fornitori affidabili: Supabase (database e accesso), Vercel (hosting), Google (accesso, se lo scegliete), OpenFreeMap (mappa) e Anthropic (lettura delle foto del quaderno e traduzione delle descrizioni). Alcuni trattano dati fuori dall'UE in base alle clausole contrattuali tipo della Commissione europea. Non vendiamo i dati e non li cediamo per pubblicità.",
        ],
      },
      {
        heading: "I vostri diritti",
        paragraphs: [
          "Avete diritto di chiedere accesso ai vostri dati, rettifica, cancellazione, limitazione del trattamento e portabilità, e di opporvi al trattamento. Per una prenotazione potete rivolgervi anche direttamente all'attività.",
          "Se ritenete che i vostri diritti siano stati violati, potete presentare reclamo all'Agenzia croata per la protezione dei dati personali (azop.hr) o all'autorità del vostro paese.",
        ],
      },
    ],
  }),
};

export function legalText(doc: LegalDoc, locale: string): LegalText {
  const l = (["hr", "en", "de", "it"].includes(locale) ? locale : "en") as LegalLocale;
  return (doc === "terms" ? TERMS : PRIVACY)[l]();
}

/** Kontakt za zahtjeve o podacima, ako je upisan. */
export function legalContact(): string | null {
  return OPERATOR.email;
}
