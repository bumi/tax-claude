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
  <a href="gedanken.html">Gedankenexperiment</a>
</nav>
<main class="page">
  <header class="stack-s">
    <div class="eyebrow">Geprüfte Auswahl</div>
    <h1>ETFs je Anlageklasse</h1>
    <p class="lead">Weit verbreitete, große Fonds in 19 Anlageklassen, mit Kosten, Größe, Renditen und Link zur justETF-Seite. Die Liste ist alphabetisch sortiert und nicht abschließend. Welche Fonds zu deiner Rechnung passen, erklärt dir der Assistent (unten rechts). Weitere Fonds findest du in der <a href="https://www.justetf.com/de/search.html?search=ETFS" target="_blank" rel="noopener">justETF-Suche</a> und im <a href="https://www.finanzfluss.de/informer/etf/suche/" target="_blank" rel="noopener">Finanzfluss-ETF-Vergleich</a>.</p>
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
    <p class="note">Daten laut justETF-Profilseiten, Stand {e(stand.group(1) if stand else '')} (erweiterte Klassen: {e(ext['abgerufen'])}). Kosten und Volumen ändern sich, Fonds werden geschlossen oder zusammengelegt. Prüf die aktuellen Angaben und das Basisinformationsblatt vor einem Kauf.</p>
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
