#!/usr/bin/env python3
"""Erzeugt beispiele.html (öffentliche, für alle gleiche Liste von Beispiel-ETFs) aus agent/data/etf-beispiele.md.
Aufruf: python3 agent/tools/build_beispiele.py  (aus dem Repo-Wurzelverzeichnis)"""
import html, re, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
src = (ROOT / 'agent/data/etf-beispiele.md').read_text(encoding='utf-8')
part = src.split('## Teil 1')[1]
sections = re.split(r'\n### ', part)[1:]
e = html.escape
def link(s):
    s = e(s)
    return re.sub(r'(https?://[^\s)<]+)', lambda m: f'<a href="{m.group(1)}" target="_blank" rel="noopener">Quelle</a>', s)
def infos(isin):
    if not re.match(r'^[A-Z]{2}[A-Z0-9]{9}[0-9]$', isin or ''): return ''
    return (f'<a href="https://www.justetf.com/de/etf-profile.html?isin={isin}" target="_blank" rel="noopener">justETF</a> · '
            f'<a href="https://www.finanzfluss.de/informer/etf/{isin.lower()}/" target="_blank" rel="noopener">Finanzfluss</a>')
def inline(s):
    s = e(s)
    s = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', s)
    return re.sub(r'(https?://[^\s)<]+)', lambda m: f'<a href="{m.group(1)}" target="_blank" rel="noopener">Quelle</a>', s)
out = []
TOC = []
ids = {'1': 'msci-world', '2': 'welt', '3': 'schwellenlaender', '4': 'small-caps', '5': 'staatsanleihen', '6': 'geldmarkt', '7': 'gold', '8': 'immobilien', '9': 'bitcoin'}
for sec in sections:
    title, _, body = sec.partition('\n')
    m = re.match(r'(\d+)\.\s*(.*)', title.strip())
    if not m: continue  # z. B. „Sparpläne“
    sid = ids.get(m.group(1), 'k' + m.group(1))
    TOC.append((sid, re.sub(r'\s*\(.*', '', m.group(2))))
    out.append(f'<section class="card stack" id="{sid}"><h2>{e(m.group(2))}</h2>')
    lines = body.split('\n'); i = 0
    while i < len(lines):
        ln = lines[i]
        if ln.startswith('| ') and i + 1 < len(lines) and lines[i + 1].startswith('|---'):
            head = [c.strip() for c in ln.strip('|').split('|')]
            rows = []
            i += 2
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in lines[i].strip('|').split('|')]); i += 1
            rows.sort(key=lambda r: r[0].lower())  # alphabetisch: keine Rangfolge
            qi = head.index('Quelle') if 'Quelle' in head else None
            ii = head.index('ISIN') if 'ISIN' in head else None
            hs = [h for k, h in enumerate(head) if k != qi] + ['Mehr Infos']
            out.append('<div class="scroll"><table class="tbl"><thead><tr>' + ''.join(f'<th>{e(h)}</th>' for h in hs) + '</tr></thead><tbody>')
            for r in rows:
                isin = r[ii] if ii is not None and ii < len(r) else ''
                cells = [c for k, c in enumerate(r) if k != qi]
                out.append('<tr>' + ''.join(f'<td>{e(c)}</td>' for c in cells) + f'<td style="white-space:nowrap">{infos(isin)}</td></tr>')
            out.append('</tbody></table></div>')
            continue
        if ln.startswith('**') and ln.endswith('**'):
            out.append(f'<h3>{e(ln.strip("*"))}</h3>')
        elif ln.startswith('- '):
            items = []
            while i < len(lines) and lines[i].startswith('- '):
                items.append(f'<li>{inline(lines[i][2:])}</li>'); i += 1
            out.append('<ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px">' + ''.join(items) + '</ul>')
            continue
        elif ln.strip() and not ln.startswith('---'):
            out.append(f'<p class="small" style="margin:0">{inline(ln)}</p>')
        i += 1
    out.append('</section>')
# Erweiterte Liste (einzeln bei justETF geprüft)
import json
ext = json.loads((ROOT / 'agent/data/etf-erweitert.json').read_text(encoding='utf-8'))
for kid, k in ext['klassen'].items():
    rows = sorted(k['produkte'], key=lambda p: p['name'].lower())
    if not rows: continue
    TOC.append((kid, re.sub(r'\s*\(.*', '', k['titel'])))
    out.append(f'<section class="card stack" id="{kid}"><h2>{e(k["titel"])}</h2><div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th>ISIN</th><th>Index</th><th>TER</th><th>Volumen</th><th>Replikation</th><th>Ertrag</th><th>Rendite 5 J.</th><th>Volatilität 5 J.</th><th>Domizil</th><th>Mehr Infos</th></tr></thead><tbody>')
    for p in rows:
        g = lambda key, sub=None: e(str((p.get(key) or {}).get(sub) if sub else p.get(key) or '–') or '–')
        out.append(f'<tr><td>{e(p["name"])}</td><td>{e(p["isin"])}</td><td>{g("index")}</td><td>{g("ter").replace(" p.a.", "")}</td><td>{g("fondsgroesse")}</td><td>{g("replikation")}</td><td>{g("ertragsverwendung")}</td><td>{g("rendite", "5 Jahre")}</td><td>{g("volatilitaet", "5 Jahre")}</td><td>{g("domizil")}</td><td style="white-space:nowrap">{infos(p["isin"])}</td></tr>')
    out.append(f'</tbody></table></div><p class="small" style="margin:0">Daten von justETF, abgerufen am {e(ext["abgerufen"])}. Renditen in Euro inklusive Ausschüttungen; vergangene Renditen sind keine Garantie.</p></section>')
# Aktiv gemanagte Fonds und Mischfonds (Finanzfluss)
akt = json.loads((ROOT / 'agent/data/fonds-aktiv.json').read_text(encoding='utf-8'))
def ffinfos(isin):
    return (f'<a href="https://www.finanzfluss.de/informer/fonds/{isin.lower()}/" target="_blank" rel="noopener">Finanzfluss</a> · '
            f'<a href="https://www.fondsweb.com/de/{isin}" target="_blank" rel="noopener">fondsweb</a>')
for kid, k in akt['klassen'].items():
    rows = sorted(k['produkte'], key=lambda p: p['name'].lower())
    if not rows: continue
    sid = 'aktiv-' + kid
    TOC.append((sid, k['titel'].replace(' (aktiv)', ' (aktiv)')))
    out.append(f'<section class="card stack" id="{sid}"><h2>{e(k["titel"])}</h2><p class="note">Aktiv gemanagte Fonds kosten meist deutlich mehr als ETFs (laufende Kosten oft 1,5–2 % plus Ausgabeaufschlag), und die große Mehrheit aktiver Aktienfonds liegt über zehn Jahre hinter ihrem Vergleichsindex. Befürworter halten dagegen, dass gute Manager Verluste in Krisen begrenzen und flexibel umschichten können. Den Ausgabeaufschlag kann man oft über Fondsvermittler oder Direktbanken vermeiden. Vergleiche immer mit einem günstigen ETF und schau auf die Verluste in vergangenen Krisen.</p><div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th>ISIN</th><th>Laufende Kosten</th><th>Ausgabeaufschlag</th><th>Volumen</th><th>Rendite p. a. 10 J.</th><th>real</th><th>Max. Verlust 10 J.</th><th>Mehr Infos</th></tr></thead><tbody>')
    for p in rows:
        rn = (p.get('renditeProJahr') or {}).get('nominal', {}).get('10 J.'); rr = (p.get('renditeProJahr') or {}).get('real', {}).get('10 J.')
        dd = ((p.get('risiko') or {}).get('maxVerlust') or {}).get('10 J.')
        f2 = lambda v: '–' if v is None else (str(v).replace('.', ',') + ' %')
        note = f'<div class="small">{e(p["notiz"])}</div>' if p.get('notiz') else ''
        out.append(f'<tr><td>{e(p["name"])}{note}</td><td>{e(p["isin"])}</td><td>{e(p.get("ter") or "–")}</td><td>{e(p.get("ausgabeaufschlag") or "–")}</td><td>{e((p.get("fondsvolumen") or "–").split(" (")[0])}</td><td>{f2(rn)}</td><td>{f2(rr)}</td><td>{f2(dd)}</td><td style="white-space:nowrap">{ffinfos(p["isin"])}</td></tr>')
    out.append(f'</tbody></table></div><p class="small" style="margin:0">Daten von Finanzfluss, abgerufen am {e(akt["abgerufen"])}. Renditen nach laufenden Kosten, ohne Ausgabeaufschlag.</p></section>')
# Gold und Bitcoin selbst verwahren
TOC.append(('selbst-verwahren', 'Gold und Bitcoin selbst verwahren'))
L = lambda u, t: f'<a href="{u}" target="_blank" rel="noopener">{t}</a>'
out.append(f'''<section class="card stack" id="selbst-verwahren"><h2>Gold und Bitcoin selbst verwahren</h2>
<p class="sub">Gold und Bitcoin kann man über Börsenprodukte (ETC, ETN) kaufen oder selbst besitzen. Selbstverwahrung macht unabhängig von Emittenten und Banken, bedeutet aber volle Verantwortung für Lagerung und Sicherheit. Kritiker sehen beides als kleine Beimischung: Gold bringt keine laufenden Erträge, Bitcoin kann sehr stark fallen bis zum Totalverlust. Befürworter sehen darin Schutz vor Geldentwertung und Krisen des Finanzsystems und halten größere Anteile für sinnvoll. Händler und Plattformen verdienen an jedem Kauf; vergleiche Preise und Bedingungen selbst.</p>
<div class="two" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px">
<div class="stack-s"><h3>Gold und Silber kaufen</h3>
<ul class="sub" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
<li>Händler (Goldbarren): {L('https://degussa.com/de-de/goldbarren/','Degussa')} · {L('https://www.proaurum.de/shop/gold/goldbarren/','pro aurum')} · {L('https://philoro.de/shop/goldbarren','philoro')} · {L('https://www.ophirum.de/shop/gold','Ophirum')} · {L('https://www.goldsilbershop.de/goldbarren.html','GoldSilberShop')}</li>
<li>Goldmünzen: {L('https://degussa.com/de-de/goldmuenzen/','Degussa')} · {L('https://www.proaurum.de/shop/gold/goldmuenzen/','pro aurum')} · {L('https://philoro.de/shop/goldmuenzen','philoro')} · {L('https://www.goldsilbershop.de/goldmuenzen.html','GoldSilberShop')}</li>
<li>Preise vergleichen: {L('https://www.gold.de/kaufen/goldbarren/','gold.de Goldbarren')} · {L('https://www.gold.de/aufgeldtabelle/','Aufgeld-Tabelle')} (Portal mit zahlenden Händlern)</li>
<li>Anlagegold (Barren ab 995/1000, gängige Münzen wie Krügerrand, Maple Leaf, Philharmoniker) ist mehrwertsteuerfrei; Silber meist mit 19 %. Gewinne sind nach einem Jahr Haltedauer steuerfrei.</li>
<li>Große Stückelungen haben kleine Aufschläge, kleine Stücke große Spannen zwischen Kauf und Rückkauf.</li>
<li>Bar ohne Ausweis nur unter 2.000 €. Rechnungen aufheben: Sie belegen die Haltedauer.</li></ul></div>
<div class="stack-s"><h3>Gold sicher lagern</h3>
<ul class="sub" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
<li>Zu Hause: nur in einem zertifizierten Tresor und mit passender Hausratversicherung; Wertsachen sind oft nur bis zu einer Grenze versichert.</li>
<li>Bankschließfach: Inhalt ist nicht über die Einlagensicherung geschützt; Versicherung der Bank prüfen und ggf. eigene abschließen.</li>
<li>Beim Händler: {L('https://www.proaurum.de/leistungen/edelmetallverwahrung/','pro aurum')} · {L('https://philoro.de/lagerung','philoro')} · {L('https://www.ophirum.de/shop/mein-tresor','Ophirum')}: auf Einzel- oder Sammelverwahrung, Kosten und Insolvenzschutz achten.</li>
<li>Bestände aufteilen, niemandem davon erzählen, Fälschungen meiden: nur bei seriösen Händlern kaufen.</li></ul></div>
<div class="stack-s"><h3>Bitcoin selbst verwahren</h3>
<ul class="sub" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
<li>Kaufen bei einem nach MiCA zugelassenen Anbieter ({L('https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica','ESMA-Register')}), dann auf die eigene Wallet übertragen: „Not your keys, not your coins.“</li>
<li>Hardware-Wallets, nur direkt beim Hersteller kaufen: {L('https://bitbox.swiss/bitbox02/','BitBox02')} · {L('https://trezor.io/','Trezor')} · {L('https://coldcard.com/mk4','Coldcard')} · {L('https://blockstream.com/jade','Blockstream Jade')}. Bei Ledger gibt es Kritik (geschlossene Firmware, „Ledger Recover“, Datenleck 2020).</li>
<li>Seed-Phrase (12 oder 24 Wörter) nur offline, am besten auf Metall; nie fotografieren, abtippen oder weitergeben. Wiederherstellung mit kleinem Betrag testen.</li>
<li>Erbfall regeln, bei großen Beträgen Mehrfachsignatur (Multisig) erwägen, diskret bleiben.</li>
<li>Steuern: Gewinne nach einem Jahr Haltedauer steuerfrei. Verlust der Seed-Phrase oder Diebstahl ist nicht versichert.</li></ul></div>
</div>
<p class="small" style="margin:0">Allgemeine Information. Preise, Kosten und Bedingungen der Händler und Anbieter vor dem Kauf selbst prüfen.</p></section>''')
stand = re.search(r'Recherche-Stand: ([\d.]+)', src)
page = f'''<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ETF-Auswahl je Anlageklasse — Dein Geld</title>
<meta name="description" content="Neutrale, gleichrangige Beispiele für ETFs, ETCs und ETNs je Anlageklasse, mit Kosten, Größe und Quelle. Keine Empfehlung.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="assistant.css">
<style>.tbl td {{ font-size: 13px; }} .tbl td:first-child {{ font-weight: 500; }} h3 {{ font-size: 16px; }}</style>
</head>
<body>
<nav class="top">
  <a class="brand" href="index.html">Dein Geld</a>
  <a href="steuern.html">Steuerrechner</a>
  <a href="vermoegen.html">Vermögensrechner</a>
  <a href="portfolio.html">Portfolio-Mix</a>
  <a href="kosten.html">Vorsorge-Vergleich</a>
  <a href="mein-vermoegen.html">Mein Vermögen</a>
  <a href="gedanken.html">Gedankenexperiment</a>
</nav>
<main class="page">
  <header class="stack-s">
    <div class="eyebrow">Geprüfte Auswahl</div>
    <h1>ETFs je Anlageklasse</h1>
    <p class="lead">Weit verbreitete, große Fonds in vielen Anlageklassen, dazu aktiv gemanagte Fonds und Hinweise zur Selbstverwahrung von Gold und Bitcoin. Mit Kosten, Größe und Links zu justETF und Finanzfluss. Die Liste ist alphabetisch sortiert und nicht abschließend. Welche Fonds zu deiner Rechnung passen, erklärt dir der Assistent (unten rechts). Weitere Fonds findest du in der <a href="https://www.justetf.com/de/search.html?search=ETFS" target="_blank" rel="noopener">justETF-Suche</a> und im <a href="https://www.finanzfluss.de/informer/etf/suche/" target="_blank" rel="noopener">Finanzfluss-ETF-Vergleich</a>.</p>
    <nav class="pills" aria-label="Anlageklassen">{''.join(f'<a class="pill" style="text-decoration:none" href="#{i}">{e(t)}</a>' for i, t in TOC)}</nav>
  </header>
  <section class="card stack">
    <h2>Worauf du bei der Auswahl achten kannst</h2>
    <ul class="sub" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
      <li><strong>Index:</strong> Was genau steckt drin? MSCI World nur Industrieländer, ACWI oder FTSE All-World zusätzlich Schwellenländer.</li>
      <li><strong>Kosten (TER):</strong> Laufende Kosten pro Jahr. Wichtiger ist am Ende die Tracking-Differenz, also wie genau der Fonds dem Index folgt.</li>
      <li><strong>Größe:</strong> Große Fonds werden seltener geschlossen oder zusammengelegt.</li>
      <li><strong>Ertrag:</strong> thesaurierend (legt Erträge wieder an) oder ausschüttend (zahlt aus). Steuerlich gilt für beide die Abgeltungsteuer, thesaurierende zahlen jährlich die Vorabpauschale.</li>
      <li><strong>Replikation:</strong> physisch (kauft die Wertpapiere) oder synthetisch (bildet den Index über einen Tausch ab).</li>
      <li><strong>Sparplan:</strong> Viele Broker bieten Sparpläne ohne Gebühr an, oft nur für bestimmte Produkte oder als Aktion. Prüf die Bedingungen bei deinem Broker.</li>
    </ul>
    <p class="note">Hinweis: justETF, Finanzfluss und gold.de finanzieren sich teils über Werbung und Provisionen von Anbietern; Banken und Fondsgesellschaften verdienen an jedem verkauften Produkt. Daten laut justETF-Profilseiten, Stand {e(stand.group(1) if stand else '')} (erweiterte Klassen: {e(ext['abgerufen'])}). Kosten und Volumen ändern sich, Fonds werden geschlossen oder zusammengelegt. Prüf die aktuellen Angaben und das Basisinformationsblatt vor einem Kauf.</p>
  </section>
  {''.join(out)}
</main>
<footer class="foot">Daten von justETF und den Anbietern. Vor einem Kauf aktuelle Kosten und Basisinformationsblatt prüfen. Die Reihenfolge ist alphabetisch.</footer>
<script src="common.js"></script>
<script src="assistant.js" defer></script>
</body>
</html>
'''
(ROOT / 'beispiele.html').write_text(page, encoding='utf-8')
print('beispiele.html geschrieben,', page.count('<tr>') - 9, 'Produkte')
