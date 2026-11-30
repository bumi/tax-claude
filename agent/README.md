# Assistent für „Dein Geld“

Ein KI-Assistent als Seitenleiste auf allen Rechnern. Er sieht die Einstellungen und Ergebnisse der aktuellen Seite, rechnet mit denselben Formeln wie die Website, zitiert die geprüfte Wissensbasis und kann die Seite anpassen (Einstellungen setzen, zu Abschnitten springen, eigene Diagramme und Übersichten im Chat zeigen).

Gebaut mit [pi-durable](https://github.com/earendil-works/pi/tree/main/packages/durable): Jedes Gespräch, jeder Modellaufruf und jeder Werkzeugaufruf wird in SQLite gespeichert, bevor er angezeigt wird. Stürzt der Prozess ab oder wird die Maschine neu gestartet, läuft eine angefangene Antwort weiter.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `server.mjs` | Ein Node-Prozess: liefert die statischen Seiten aus, betreibt den Harness, `/api/chat`, `/api/stream` (Server-Sent Events), `/api/abort`, `/api/reset`, `/healthz`. Anonyme Sitzung per Cookie, Rate-Limits, Aufräumen nach 30 Tagen. |
| `lib/extension.mjs` | Systemanweisung und Werkzeuge (pi-durable-Erweiterung). |
| `lib/calc.mjs` | Rechenkern. Lädt `tax.js`, `history.js`, `sim.js` der Website, damit Zahlen identisch sind. |
| `lib/knowledge.mjs` | Wissensbasis: Markdown in `knowledge/`, nach Überschriften zerlegt, Stichwortsuche (BM25). |
| `knowledge/` | Geprüfte Fakten mit Quellen: Seiten und Einstellungen, Steuern und Haushalt, EU-Haushalt. |
| `data/etf-erweitert.json` | Zehn weitere Anlageklassen (USA, Europa, ESG, Dividenden, Japan/Pazifik, Inflations-, Unternehmens- und globale Anleihen, Rohstoffe, Mischfonds), einzeln bei justETF geprüft. Neu abrufen mit `node agent/tools/fetch_justetf.mjs`, dann `python3 agent/tools/build_beispiele.py`. |
| `lib/justetf.mjs` | Liest einzelne justETF-Profilseiten auf Anfrage (24 h Zwischenspeicher, gedrosselt, `JUSTETF_PER_HOUR`). |
| `lib/finanzfluss.mjs` | Liest einzelne Finanzfluss-Informer-Seiten auf Anfrage (Daten aus dem eingebetteten Seiten-JSON; `FINANZFLUSS_PER_HOUR`). |
| `lib/katalog.mjs`, `data/etf-katalog.json` | ETF-Katalog aus den justETF-Themenseiten: ein Abruf je Thema. Der Server erneuert ihn wöchentlich im Hintergrund (Abstand 4 s, abschaltbar mit `CATALOG_REFRESH=off`) und speichert ihn auf dem Volume. Manuell: `node agent/tools/fetch_katalog.mjs`. |
| `data/etf-beispiele.md` | Geprüfte Produktliste: Grundlage des Werkzeugs `etf_beispiele` und der Seite `beispiele.html` (neu erzeugen mit `python3 agent/tools/build_beispiele.py`). |
| `../assistant.js`, `../assistant.css` | Seitenleiste im Browser. |

### Werkzeuge

- Rechnen: `lohn_berechnen`, `sparplan_rechnen`, `sparrate_finden`, `historische_renditen`, `crashs_auflisten`
- Wissen: `wissen_suchen`, `wissen_lesen`, `etf_beispiele` (geprüfte Produkte in 19 Anlageklassen)
- ETF-Katalog: `etf_themen`, `etf_suchen` – über 2.000 Fonds in 141 Themen (Welt, Schwellenländer, Länder, Regionen, Faktoren, Dividenden, Nachhaltigkeit, Branchen, Megatrends, Rohstoffe, Krypto, Geldmarkt, Laufzeitanleihen, Mischfonds), aus den justETF-Themenseiten; gehebelte, Short-, Buffer- und Covered-Call-ETFs ausgenommen
- Quellen und Prüfung: Der Assistent darf Zahlen, Daten und Regeln nur aus Werkzeugergebnissen nehmen und verlinkt die Quelle. Fehlt in einer Antwort mit Zahlen jeder Beleg, fordert ein `onYield`-Hook einmal einen kurzen Abschnitt „Quellen und Prüfung“ nach.
- Websuche: `web_suche` fragt OpenRouter mit dem `web`-Plugin (Exa, ca. 0,7 Cent pro Suche plus Modellkosten), optional auf Domains beschränkt, und gibt Zusammenfassung und Quellen-URLs zurück. 6 h Zwischenspeicher. Umgebungsvariablen: `WEB_SEARCH_MODEL` (Standard `anthropic/claude-haiku-5.5`), `WEB_PER_HOUR` (Standard 120).
- Lebenslage: Haushalt, Kinder, Beruf, Einkommenssicherheit, Wohnen, Absicherung, Erbe, Pflege, Ziele und ein freier Text aus „Mein Vermögen“ gehen im Block `<vermoegen>` mit und steuern die Empfehlungen.
- Depot-Röntgen: `depot_roentgen` und `/api/roentgen` werten Positionen (ISIN + grober Betrag) mit Finanzfluss-Daten aus: Kosten in € pro Jahr, Anlageklassen, Regionen, Länder, Branchen über alle Fonds, Überschneidungen, Ausgabeaufschläge. Fondssuche für die Eingabe: `/api/fonds-suche?q=`.
- Fondsdetails live: `fonds_nachschlagen` fragt justETF und Finanzfluss gleichzeitig ab (Kosten, Größe, Renditen, Risiko, Länder/Branchen, Teilfreistellung, Altersvorsorgedepot, Broker mit Sparplan, ähnliche Fonds); `fonds_links` für justETF, Finanzfluss und fondsweb
- Oberfläche (führt der Browser aus): `seite_einstellen`, `abschnitt_zeigen`, `diagramm_zeigen`, `karte_zeigen`

### Anlage-Empfehlungen

Der Assistent gibt persönliche Empfehlungen, auch zu konkreten Produkten. Grundlage ist die geprüfte Produktliste `data/etf-beispiele.md` (Werkzeug `etf_beispiele`, auch als Seite `beispiele.html`). Er begründet Empfehlungen, nennt Alternativen eines anderen Anbieters und erklärt Risiken. Die Nutzung ist für ausgewählte interne Nutzer gedacht; der Betreiber verfügt über die nötigen Erlaubnisse. Hintergrund zur Rechtslage für öffentliche Angebote: `data/recht-anlageberatung.md`.

## Lokal starten

```bash
cd agent && npm install
AGENT_PROVIDER=faux node server.mjs          # ohne Sprachmodell, mit Test-Antworten
OPENROUTER_API_KEY=… node server.mjs          # mit echtem Modell
# dann http://localhost:8080
```

Umgebungsvariablen: `OPENROUTER_API_KEY`, `AGENT_MODEL` (Standard `anthropic/claude-sonnet-5.5`), `DATA_DIR`, `PORT`, `RETENTION_DAYS`, `LIMIT_SESSION_HOUR`, `LIMIT_IP_HOUR`, `LIMIT_GLOBAL_DAY`, `PUBLIC_URL`.

## Auf Fly.io deployen

```bash
fly auth login                                     # einmalig, im Browser bestätigen
fly launch --copy-config --no-deploy --name dein-geld --region fra
fly volumes create dein_geld_data --region fra --size 1
fly secrets set OPENROUTER_API_KEY=…
fly deploy
fly scale count 1                                  # genau eine Maschine (eine Datenbank, ein Schreiber)
fly logs
```

Die Maschine läuft dauerhaft (`min_machines_running = 1`), damit angefangene Antworten nicht durch Auto-Stop unterbrochen werden. Kosten: eine `shared-cpu-1x`-Maschine mit 512 MB und 1 GB Volume, dazu die Modellkosten bei OpenRouter (Limit dort zusätzlich setzen).

## Offene Punkte

- Gespräche in der pi-durable-Datenbank werden nicht einzeln gelöscht; nach 30 Tagen wird nur die Zuordnung Cookie → Gespräch entfernt. Für echte Löschung: Datenbank regelmäßig rotieren oder eine Löschfunktion ergänzen.
- Datenschutzerklärung und Impressum ergänzen (Verarbeitung durch OpenRouter und den Modellanbieter, Speicherort Frankfurt).
- Das Rate-Limit liegt im Speicher und beginnt nach einem Neustart von vorn.

## Datenquellen für Fonds

- **justETF:** Themenseiten (Katalog) und Profilseiten (Details). Keine offizielle API; die Seiten sind laut robots.txt erlaubt. Verlinkt wird immer auf justETF.
- **Finanzfluss:** Informer-Seiten je ETF (Details). Die Fondssuche dort lädt ihre Ergebnisse erst im Browser und wird nicht genutzt.
- **fondsweb:** blockiert automatische Abrufe (Cloudflare-Prüfung). Wird nur verlinkt, z. B. für aktiv gemanagte Fonds.
- Ändert eine Seite ihr Layout, liefern die Parser leere Felder. Dann `lib/katalog.mjs`, `lib/justetf.mjs` bzw. `lib/finanzfluss.mjs` anpassen.
