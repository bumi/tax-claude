// Steuer- und Abgaben-Engine 2026 (Lohnsteuer Steuerklasse I), gemeinsam für Steuerrechner und Vorsorge-Vergleich
(function () {
  'use strict';
  // ── Parameter 2026 ─────────────────────────────────────────────────────────
  const P = {
    bbgKV: 69750, bbgRV: 101400,
    kv: 0.146, kvReduced: 0.140, zusatz: 0.029,
    pv: 0.036, pvChildless: 0.006, rv: 0.186, av: 0.026,
    werbung: 1230, sonder: 36, soliFrei: 20350,
    midiLow: 603, midiHigh: 2000,
    durchschnitt: 51944, rentenwert: 42.52,
  };

  // Tarif 2026 (§ 32a EStG) auf das zu versteuernde Einkommen
  function incomeTax(zvE) {
    const x = Math.floor(Math.max(0, zvE));
    let t;
    if (x <= 12348) t = 0;
    else if (x <= 17799) { const y = (x - 12348) / 1e4; t = (914.51 * y + 1400) * y; }
    else if (x <= 69878) { const z = (x - 17799) / 1e4; t = (173.10 * z + 2397) * z + 1034.87; }
    else if (x <= 277825) t = 0.42 * x - 11135.63;
    else t = 0.45 * x - 19470.38;
    return Math.floor(t);
  }
  const soli = it => it <= P.soliFrei ? 0 : Math.floor(Math.min(it * 0.055, 0.119 * (it - P.soliFrei)) * 100) / 100;

  // Sozialabgaben pro Jahr. Im Übergangsbereich (Midijob) gelten reduzierte Bemessungsgrundlagen (§ 20 SGB IV).
  function social(annual, kids) {
    const m = annual / 12;
    const rKV = (P.kv + P.zusatz) / 2, rPV = P.pv / 2, rRV = P.rv / 2, rAV = P.av / 2;
    const extra = kids ? 0 : P.pvChildless;
    let beAN = m, beAll = m;
    if (m > P.midiLow && m <= P.midiHigh) {
      const G = P.midiLow, O = P.midiHigh;
      const totalRate = P.kv + P.zusatz + P.pv + P.rv + P.av;
      const F = 0.28 / totalRate; // Faktor F nach § 163 Abs. 10 SGB VI
      beAN = O / (O - G) * (m - G);
      beAll = F * G + (O / (O - G) - G / (O - G) * F) * (m - G);
    }
    const capK = v => Math.min(v, P.bbgKV / 12), capR = v => Math.min(v, P.bbgRV / 12);
    // Kinderlosenzuschlag: im Übergangsbereich auf die Gesamt-Bemessungsgrundlage, trägt der AN allein
    const an = { kv: capK(beAN) * rKV, pv: capK(beAN) * rPV + capK(beAll) * extra, rv: capR(beAN) * rRV, av: capR(beAN) * rAV };
    const all = { kv: capK(beAll) * rKV * 2, pv: capK(beAll) * rPV * 2, rv: capR(beAll) * rRV * 2, av: capR(beAll) * rAV * 2 };
    const ag = { kv: all.kv - capK(beAN) * rKV, pv: all.pv - capK(beAN) * rPV, rv: all.rv - capR(beAN) * rRV, av: all.av - capR(beAN) * rAV };
    const y = o => { const r = {}; for (const k in o) r[k] = o[k] * 12; return r; };
    return { an: y(an), ag: y(ag), kvBaseAN: capK(beAN) * 12 };
  }
  const sum = o => o.kv + o.pv + o.rv + o.av;

  // conv: Entgeltumwandlung für die Betriebsrente pro Jahr (steuerfrei bis 8 %, sozialabgabenfrei bis 4 % der BBG RV)
  // capUsed: bereits durch andere Beiträge (z. B. Arbeitgeberzuschuss) genutzter Teil der 8-%- bzw. 4-%-Grenze
  function calc(annual, kids, church, conv = 0, capUsed = 0) {
    const taxBase = annual - Math.min(conv, Math.max(0, 0.08 * P.bbgRV - capUsed));
    const svBase = annual - Math.min(conv, Math.max(0, 0.04 * P.bbgRV - capUsed));
    const s = social(svBase, kids);
    // Vorsorgepauschale ab 2026: RV + KV (ermäßigter Satz) + PV + AV, AV nur im Rahmen von 1.900 €.
    // Immer vom vollen (beitragspflichtigen) Arbeitslohn, auch im Übergangsbereich (BMF-Schreiben vom 14.08.2025).
    const kB = Math.min(taxBase, P.bbgKV), rB = Math.min(taxBase, P.bbgRV); // Basis: steuerpflichtiger Lohn (BMF 14.08.2025)
    const kvpv = kB * (P.kvReduced / 2 + P.zusatz / 2) + kB * (P.pv / 2 + (kids ? 0 : P.pvChildless));
    const vorsorge = Math.ceil(rB * P.rv / 2 + Math.max(kvpv, Math.min(kvpv + rB * P.av / 2, 1900)));
    const zvE = Math.max(0, taxBase - P.werbung - P.sonder - vorsorge);
    const it = incomeTax(zvE), so = soli(it), ki = church ? Math.floor(it * 0.09) : 0;
    const an = sum(s.an), ag = sum(s.ag);
    return { annual, zvE, it, so, ki, an, ag, sv: s, svBase, taxBase, net: annual - conv - it - so - ki - an, labor: annual + ag };
  }

  window.TAX = { P, incomeTax, soli, social, calc };
})();
