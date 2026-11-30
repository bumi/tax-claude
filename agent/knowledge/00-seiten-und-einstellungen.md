# Die Seiten von „Dein Geld“ und ihre Einstellungen

Alle Rechner lesen ihre Einstellungen aus dem Link (Query-Parameter). Der Assistent ändert Einstellungen mit dem Werkzeug `seite_einstellen`; die Seite lädt dann mit den neuen Werten neu. Beträge in Euro, Prozent als Zahl (6.5 = 6,5 %), ja/nein als true/false.

Gemeinsame Werte, die zwischen den Seiten weitergegeben werden: salary, years, start, rate, dyn, inf, crashMode, crashList, seed, startAge, endAge.

## steuern.html – Steuerrechner 2026
Zeigt Brutto, Netto, Arbeitgeberkosten, Grenzbelastung, Sozialabgaben, Rentenpunkte, Geldfluss (Sankey), Bundeshaushalt 2026 mit Detailfenstern, EU-Ausgaben, Mehrwertsteuer, weitere Steuern (Alltagsrechner), Sparen mit Abgeltungsteuer, Inflation, Ausblick.
Abschnitte (Anker): geldfluss, haushalt, mwst, weitere, sparen, inflation, ausblick, quellen.
Parameter:
- salary: Bruttogehalt pro Monat (604–50000), Standard 4330 (Durchschnittsentgelt 2026)
- kids: Kinder (true/false) – nur Pflegeversicherung
- church: Kirchensteuer (true/false)
- spend: Anteil des Nettos, der ausgegeben wird, in % (0–100), Standard 85
- rent: Miete (bruttokalt) in % des Nettos (0–60), Standard 28

## vermoegen.html – Vermögensrechner
Sparplan mit Ansparphase und Entnahme, gesetzliche Rente, empfohlene Sparrate (Ziel: Geld reicht in 9 von 10 Simulationen), Crash-Szenarien, echte Geschichte ab 1970, Simulation mit 1.000 Verläufen, Lebens-Zeitstrahl.
Parameter:
- salary (1000–12000), grv (gesetzlich rentenversichert, true/false), grvSince (Alter bei Beitragsbeginn, 16–45)
- start: Startkapital (0–200000), rate: monatliche Sparrate (25–3000), dyn: jährliche Erhöhung in % (0–10), years: Ansparzeit (1–50)
- preset: Anlage – mix (Ausgewogen 70/30), festgeld, gold, msci (MSCI World), sp500, btc, custom
- ret: Rendite % p. a. (0–20), vol: Schwankung %, ter: laufende Kosten % (0–2), inf: Inflation % (0–8)
- taxMode: mix | etf | annual | free; tax: Steuern berücksichtigen (true/false)
- crashMode: manual | random; crashList: z. B. "gfc:5,dotcom:20" (Crash-ID:Jahr); Crash-IDs: covid (Corona 2020), z2022 (Zinswende 2022), bm1987 (Schwarzer Montag 1987), dotcom (Dotcom 2000), gfc (Finanzkrise 2007), oil (Ölkrise 1973), r1937 (Rezession 1937), wwk (Weltwirtschaftskrise 1929), japan (Japan-Blase 1989)
- mc: Simulation an (true/false), mcSeed: Zufallsstartwert
- real: Anzeige in heutiger Kaufkraft (true, Standard) oder nominal (false)
- w: monatliche Entnahme in heutiger Kaufkraft (100–10000), wInf: Entnahme steigt mit Inflation
- startAge (16–110), endAge (Lebensende für die Planung)
- hist: echte Geschichte (true/false), histYear: Startjahr (1970–2025)
Abschnitte: Ausgangslage, Sparplan, Anlage, Crashs, Entnahme.

## portfolio.html – Portfolio-Mix
Neun Bausteine (Index der Parameter m0…m8): 0 MSCI World, 1 MSCI ACWI, 2 Schwellenländer, 3 Nebenwerte (Small Caps), 4 Gold, 5 Staatsanleihen, 6 Immobilien-Aktien, 7 Bitcoin, 8 Tagesgeld/Geldmarkt.
Parameter:
- target: gewünschte Schwankung pro Jahr in % (Rendite-Risiko-Karte)
- sel: gewähltes typisches Depot (Index), -1 = eigene Aufteilung
- m0…m8: eigene Aufteilung in % (Summe wird auf 100 % normiert)
- start, rate, dyn, inf, years: Sparplan
- mode: mc (Simulation) | hist (echte Geschichte) | crash (Durchschnitt + Crashs); histStart: Startjahr
- rebal: jährliches Rebalancing (true/false); real: Kaufkraft (true) oder nominal
- crashMode, crashList, seed, mcSeed wie oben

## kosten.html – Vorsorge-Vergleich
Vergleicht ETF-Sparplan, Bank-Fondssparplan, fondsgebundene Rentenversicherung, Altersvorsorgedepot (ab 2027) und Betriebsrente bei gleichem Netto-Aufwand.
Parameter: budget (Netto-Aufwand pro Monat), salary, years, kids (Anzahl), childless (true/false), ret (Rendite %), payYears (Auszahlungsjahre), payRet (Rendite in der Auszahlphase %), taxOld (persönlicher Steuersatz im Alter %), inf, real.

## gedanken.html – Gedankenexperiment
Was wäre, wenn man Rentenbeitrag (gmode=rv), Lohnsteuer (gmode=tax) oder alle Abgaben (gmode=all) selbst anlegt; dazu alternative Steuer- und Geldmodelle mit Pro und Contra.
Parameter: salary, gmode, years (5–47), ret (0–9), inf (0–5), gdyn (Betrag wächst mit Inflation).

## index.html – Startseite
Überblick über alle Rechner.
