// Depot-Röntgen: wertet grobe Depot-Positionen aus (ISIN + ungefährer Betrag).
// Daten je Fonds von Finanzfluss (Verteilungen, Kosten), Name ersatzweise aus dem ETF-Katalog.
import * as finanzfluss from "./finanzfluss.mjs";

const COUNTRY = { US: "USA", JP: "Japan", GB: "Großbritannien", CA: "Kanada", CH: "Schweiz", DE: "Deutschland", FR: "Frankreich", NL: "Niederlande", AU: "Australien", CN: "China", TW: "Taiwan", IN: "Indien", KR: "Südkorea", DK: "Dänemark", SE: "Schweden", IT: "Italien", ES: "Spanien", BR: "Brasilien", IE: "Irland", HK: "Hongkong", SA: "Saudi-Arabien", ZA: "Südafrika", MX: "Mexiko", FI: "Finnland", BE: "Belgien", NO: "Norwegen", SG: "Singapur", IL: "Israel", AT: "Österreich" };
const REGION = { "North America": "Nordamerika", Europe: "Europa", Asia: "Asien", Australia: "Australien/Ozeanien", "South America": "Südamerika", Africa: "Afrika", "Middle East": "Naher Osten" };
const ASSET = { stock: "Aktien", bond: "Anleihen", cash: "Liquidität", other: "Sonstiges", commodity: "Rohstoffe", realestate: "Immobilien", preferred: "Vorzugsaktien", convertible: "Wandelanleihen" };
const r1 = (v) => Math.round(v * 10) / 10;

// Verteilung aufaddieren; zählt den Betrag zur Basis nur, wenn der Fonds Daten dazu hat
function add(acc, dist, value) { const e = Object.entries(dist || {}); if (!e.length) return 0; for (const [k, w] of e) acc[k] = (acc[k] || 0) + value * (w / 100); return value; }
function top(acc, total, names, n = 8) {
	if (!total) return [];
	return Object.entries(acc).filter(([, v]) => v / total >= 0.0005).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ name: names?.[k] || k, anteil: r1((v / total) * 100) }));
}
// Länder-Überschneidung zweier Fonds: Summe der kleineren Gewichte (0–100 %)
function overlap(a, b) { let s = 0; for (const k of Object.keys(a || {})) if (b?.[k]) s += Math.min(a[k], b[k]); return r1(s); }

/**
 * positions: [{ isin, wert (€), name? }]
 * catalog: optional Map isin → { name, ter } als Ersatz, wenn Finanzfluss nichts liefert
 */
export async function analyze(positions, { catalog } = {}) {
	const list = (positions || []).filter((p) => p && p.isin && p.wert > 0).slice(0, 25);
	const rows = [];
	for (const p of list) {
		const isin = String(p.isin).trim().toUpperCase();
		let d = null, fehler;
		try { d = await finanzfluss.lookup(isin); if (d?.gefunden === false) d = null; } catch (e) { fehler = e.message; }
		const c = catalog?.get?.(isin);
		rows.push({ isin, wert: p.wert, name: d?.name || c?.name || p.name || isin, d, fehler: d ? undefined : (fehler || "keine Daten bei Finanzfluss") , terFallback: c?.ter });
	}
	const total = rows.reduce((a, r) => a + r.wert, 0);
	if (!total) return { hinweis: "Keine Positionen mit Betrag." };
	const laender = {}, regionen = {}, branchen = {}, klassen = {}, basis = { l: 0, r: 0, b: 0, k: 0 };
	let kosten = 0, kostenBasis = 0, top10 = 0, top10Basis = 0, aktiv = 0, synth = 0, aussch = 0, mitAA = [];
	for (const r of rows) {
		const raw = r.d?.roh;
		const ter = raw?.ter ?? r.terFallback ?? null;
		if (ter != null) { kosten += r.wert * ter / 100; kostenBasis += r.wert; }
		if (raw) {
			basis.l += add(laender, raw.laender, r.wert); basis.r += add(regionen, raw.regionen, r.wert); basis.b += add(branchen, raw.branchen, r.wert); basis.k += add(klassen, raw.anlageklassen, r.wert);
			if (raw.top10 != null) { top10 += r.wert * raw.top10 / 100; top10Basis += r.wert; }
			if (raw.fondstyp && !/ETF|ETC|ETN|ETP/i.test(raw.fondstyp)) aktiv += r.wert;
			if (raw.synthetisch) synth += r.wert;
			if (raw.ausschuettend) aussch += r.wert;
			if (raw.ausgabeaufschlag > 0 && raw.fondstyp && !/ETF|ETC|ETN|ETP/i.test(raw.fondstyp)) mitAA.push(`${r.name} (${String(raw.ausgabeaufschlag).replace(".", ",")} %)`);
		}
	}
	// Überschneidungen zwischen Fonds mit Daten
	const pairs = [];
	const withData = rows.filter((r) => r.d?.roh && Object.keys(r.d.roh.laender || {}).length);
	for (let i = 0; i < withData.length; i++) for (let j = i + 1; j < withData.length; j++) {
		const a = withData[i], b = withData[j];
		const sameIndex = a.d.roh.index && a.d.roh.index === b.d.roh.index && a.d.roh.index !== "N/A";
		const ov = overlap(a.d.roh.laender, b.d.roh.laender);
		if (sameIndex || ov >= 60) pairs.push({ fonds: [a.name, b.name], gleicherIndex: sameIndex || undefined, laenderUeberschneidung: ov });
	}
	const terAvg = kostenBasis ? (kosten / kostenBasis) * 100 : null;
	const regionTop = top(regionen, basis.r, REGION, 6), landTop = top(laender, basis.l, COUNTRY, 10), branchTop = top(branchen, basis.b, null, 10);
	const hinweise = [];
	const us = basis.l ? (laender.US || 0) / basis.l * 100 : 0;
	if (us > 65) hinweise.push(`Rund ${Math.round(us)} % der Fonds mit Länderdaten stecken in US-Unternehmen. Das ist der Weltmarkt-Anteil der USA, aber auch ein Klumpen in einem Land und einer Währung.`);
	if (branchTop[0] && branchTop[0].anteil > 20) hinweise.push(`Größte Branche: ${branchTop[0].name} mit ${branchTop[0].anteil} %.`);
	if (pairs.length) hinweise.push(`${pairs.length} Fondspaar(e) überschneiden sich stark; das erhöht die Komplexität, aber kaum die Streuung.`);
	if (terAvg != null && terAvg > 0.8) hinweise.push(`Durchschnittliche laufende Kosten von ${String(r1(terAvg)).replace(".", ",")} % pro Jahr; ein breiter ETF kostet oft 0,1–0,25 %.`);
	if (mitAA.length) hinweise.push(`Fonds mit Ausgabeaufschlag: ${mitAA.join(", ")}. Beim Nachkaufen über einen Fondsvermittler lässt er sich oft vermeiden.`);
	if (rows.length > 8) hinweise.push(`${rows.length} Positionen: Mehr Fonds bedeuten nicht automatisch mehr Streuung.`);
	if (rows.some((r) => !r.d)) hinweise.push(`Für ${rows.filter((r) => !r.d).length} Position(en) gab es keine Detaildaten; sie fehlen in Länder- und Branchenaufteilung.`);
	return {
		summe: Math.round(total),
		positionen: rows.map((r) => ({ name: r.name, isin: r.isin, anteil: r1((r.wert / total) * 100), ter: r.d?.roh?.ter ?? r.terFallback ?? null, typ: r.d?.roh?.fondstyp || null, index: r.d?.roh?.index || null, finanzfluss: finanzfluss.pageUrl(r.isin, r.d?.roh?.fondstyp && !/ETF|ETC|ETN|ETP/i.test(r.d.roh.fondstyp) ? "fonds" : "etf"), justetf: `https://www.justetf.com/de/etf-profile.html?isin=${r.isin}`, fehler: r.fehler })),
		kosten: { terDurchschnitt: terAvg != null ? Math.round(terAvg * 100) / 100 : null, euroProJahr: Math.round(kosten), hinweis: "laufende Kosten (TER), ohne Ausgabeaufschläge, Depot- und Ordergebühren" },
		anlageklassen: top(klassen, basis.k, ASSET, 6),
		abdeckung: { laenderAnteilDesDepots: r1((basis.l / total) * 100), hinweis: "Länder, Regionen und Branchen beziehen sich nur auf die Fonds mit Daten (z. B. ohne Gold- oder Bitcoin-Produkte)." },
		regionen: regionTop, laender: landTop, branchen: branchTop,
		konzentration: { top10Durchschnitt: top10Basis ? r1((top10 / top10Basis) * 100) : null, aktivGemanagtAnteil: r1((aktiv / total) * 100), synthetischAnteil: r1((synth / total) * 100), ausschuettendAnteil: r1((aussch / total) * 100) },
		ueberschneidungen: pairs,
		hinweise,
		stand: new Date().toISOString().slice(0, 10),
		quelle: "Finanzfluss (Verteilungen, Kosten); Werte sind grobe Schätzungen aus den angegebenen Spannen",
	};
}
