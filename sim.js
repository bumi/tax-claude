// Gemeinsame Simulationsdaten für Vermögensrechner und Portfolio-Mix
(function () {
  'use strict';

  // Historische Crashs (Aktien: US-Index bzw. Nikkei bei Japan, Kurs ohne Dividenden)
  // depth: Fall vom Hoch zum Tief, fall/rec: Monate Fall bzw. Erholung bis zum alten Hoch
  // weight: relative Häufigkeit im Zufallsmodus
  // assets: Gesamtrendite (inkl. Zinsen/Ausschüttungen) der anderen Bausteine im selben Zeitfenster
  //         [Fall, Erholung] in Prozent, in Landeswährung (USD, Japan: JPY); null = keine Daten
  //         (dann Modell über den Gleichlauf mit Aktien). Quellen: Shiller/FRED (10-j. US-Staatsanleihen
  //         aus Renditen), Nareit All Equity REITs (ab 1972), Goldpreis monatlich (1929/1937: gesetzlich
  //         fixiert, 1934 auf 35 $ angehoben), Japan: JGB 10 J. (Finanzministerium Japan), Gold in Yen;
  //         Corona/2022 tagesgenau (Gold: COMEX-Future, Immobilien: VNQ, Bitcoin: Tageskurse).
  const CRASHES = [
    { id: 'covid', name: 'Corona 2020', short: 'Corona', sub: '−34 % · 5 Mon. Erholung', depth: .34, fall: 1, rec: 5, weight: 3,
      assets: { gold: [3.3, 18.7], bond: [7.8, 1.1], immo: [-41.5, 44.5], btc: [-33.4, 86.9] } },
    { id: 'z2022', name: 'Zinswende 2022', short: 'Zinswende', sub: '−25 % · 15 Mon. Erholung', depth: .25, fall: 9, rec: 15, weight: 3,
      assets: { gold: [-6.8, 21.0], bond: [-16.4, 2.8], immo: [-31.9, 17.9], btc: [-58.8, 117.2] } },
    { id: 'bm1987', name: 'Schwarzer Montag 1987', short: '1987', sub: '−34 % · ca. 1,5 J. Erholung', depth: .34, fall: 3, rec: 20, weight: 2,
      assets: { gold: [5.4, -22.8], bond: [1.5, 22.6], immo: [-10.6, 27.5], btc: null } },
    { id: 'dotcom', name: 'Dotcom 2000', short: 'Dotcom', sub: '−49 % · ca. 4,5 J. Erholung', depth: .49, fall: 30, rec: 56, weight: 2,
      assets: { gold: [10.8, 110.4], bond: [36.7, 14.0], immo: [38.4, 198.4], btc: null } },
    { id: 'gfc', name: 'Finanzkrise 2007', short: 'Finanzkrise', sub: '−57 % · ca. 4 J. Erholung', depth: .57, fall: 17, rec: 49, weight: 2,
      assets: { gold: [22.4, 72.4], bond: [20.9, 19.9], immo: [-63.4, 236.8], btc: null } },
    { id: 'oil', name: 'Ölkrise 1973', short: 'Ölkrise', sub: '−48 % · ca. 6 J. Erholung', depth: .48, fall: 21, rec: 69, weight: 2,
      assets: { gold: [144.6, 304.4], bond: [2.3, 38.2], immo: [-29.8, 247.4], btc: null } },
    { id: 'r1937', name: 'Rezession 1937', short: '1937', sub: '−60 % · ca. 4 J. Erholung', depth: .60, fall: 62, rec: 47, weight: 1,
      assets: { gold: [0, 0], bond: [14.5, 12.4], immo: null, btc: null } },
    { id: 'wwk', name: 'Weltwirtschaftskrise 1929', short: '1929', sub: '−86 % · 22 J. bis zum alten Hoch', depth: .86, fall: 33, rec: 270, weight: 0.5,
      assets: { gold: [0, 69.3], bond: [8.7, 92.7], immo: null, btc: null } },
    { id: 'japan', name: 'Japan-Blase 1989', short: 'Japan', sub: '−82 % · 34 J. bis zum alten Hoch', depth: .82, fall: 230, rec: 179, weight: 0.5,
      assets: { gold: [53.9, 234.7], bond: [139.2, 13.2], immo: null, btc: null } },
  ];
  const CRASH_BY = Object.fromEntries(CRASHES.map(c => [c.id, c]));

  // Zufällige Crash-Folge: in jedem Jahr ohne laufenden Crash startet mit 1:8 ein neuer
  function randomEvents(seed, H) {
    const rnd = U.rng(seed), total = CRASHES.reduce((a, c) => a + c.weight, 0), out = [];
    let y = 1 + Math.floor(rnd() * 3);
    while (y <= H) {
      if (rnd() < 1 / 8) {
        let x = rnd() * total, cr = CRASHES[0];
        for (const c of CRASHES) { x -= c.weight; if (x <= 0) { cr = c; break; } }
        out.push({ id: cr.id, year: y });
        y += Math.ceil((cr.fall + Math.min(cr.rec, 60)) / 12) + 1; // erst nach Fall und (weitgehender) Erholung
      } else y++;
    }
    return out;
  }
  // Gültige, sortierte Ereignisliste (gleiches Startjahr: der letzte gewinnt)
  function normalize(list) {
    const byYear = new Map();
    list.filter(e => e.year >= 1 && CRASH_BY[e.id]).forEach(e => byYear.set(e.year, e));
    return [...byYear.values()].sort((a, b) => a.year - b.year);
  }
  // Crash-Fenster in Monaten; ein neuer Crash beendet die Erholung des vorigen
  function windows(events, N) {
    const out = [];
    events.forEach((ev, i) => {
      const cr = CRASH_BY[ev.id], cs = (ev.year - 1) * 12, next = events[i + 1];
      const end = Math.min(N, cs + cr.fall + cr.rec, next ? (next.year - 1) * 12 : Infinity);
      if (end > cs) out.push({ cr, cs, end, year: ev.year });
    });
    return out;
  }

  // Einstellungen zwischen den Rechnern teilen (nur in diesem Browser)
  const KEY = 'deingeld.sparplan.v1';
  function save(obj) { try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) { /* ignorieren */ } }
  function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }

  window.SIM = { CRASHES, CRASH_BY, randomEvents, normalize, windows, save, load };
})();
