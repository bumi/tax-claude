// Rechenkern für den Assistenten. Nutzt dieselben Dateien wie die Website (tax.js, history.js, sim.js),
// damit Steuern, historische Renditen und Crash-Daten identisch sind.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function loadBrowserScripts(files) {
	const sandbox = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, console };
	sandbox.window.localStorage = sandbox.localStorage;
	vm.createContext(sandbox);
	for (const f of files) vm.runInContext(readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
	return sandbox.window;
}

const W = loadBrowserScripts(["tax.js", "history.js", "sim.js"]);
export const TAX = W.TAX;
export const HIST = W.HIST;
export const SIM = W.SIM;

const r2 = (v) => Math.round(v * 100) / 100;

/** Lohnabrechnung 2026 für ein Monatsbrutto (Steuerklasse I, gesetzlich versichert). Alle Beträge pro Monat. */
export function payroll({ salary, kids = false, church = false }) {
	const c = TAX.calc(salary * 12, kids, church);
	const m = (v) => r2(v / 12);
	const P = TAX.P;
	const bund = c.it * 0.425 + c.so, land = c.it * 0.425, gem = c.it * 0.15;
	return {
		brutto: salary,
		netto: m(c.net),
		lohnsteuer: m(c.it),
		soli: m(c.so),
		kirchensteuer: m(c.ki),
		sozialabgabenArbeitnehmer: m(c.an),
		sozialabgabenArbeitgeber: m(c.ag),
		arbeitskosten: m(c.labor),
		zuVersteuerndesEinkommenJahr: Math.round(c.zvE),
		sozialversicherung: {
			rente: { du: m(c.sv.an.rv), arbeitgeber: m(c.sv.ag.rv) },
			kranken: { du: m(c.sv.an.kv), arbeitgeber: m(c.sv.ag.kv) },
			pflege: { du: m(c.sv.an.pv), arbeitgeber: m(c.sv.ag.pv) },
			arbeitslosen: { du: m(c.sv.an.av), arbeitgeber: m(c.sv.ag.av) },
		},
		steuerVerteilungJahr: { bund: Math.round(bund), land: Math.round(land), gemeinde: Math.round(gem) },
		rentenpunkteProJahr: r2(Math.min(salary * 12, P.bbgRV) / P.durchschnitt),
		rentenanspruchProJahrMonatlich: r2((Math.min(salary * 12, P.bbgRV) / P.durchschnitt) * P.rentenwert),
		hinweis: "Steuerklasse I, gesetzlich versichert, durchschnittlicher Zusatzbeitrag 2,9 %; Rechtsstand 2026.",
	};
}

/** Grenzbelastung: Was von 100 € mehr Brutto im Monat übrig bleibt. */
export function marginal({ salary, kids = false, church = false }) {
	const a = TAX.calc(salary * 12, kids, church), b = TAX.calc(salary * 12 + 1200, kids, church);
	return { vonHundertEuroMehrBleiben: r2(((b.net - a.net) / 1200) * 100), davonSteuer: r2((((b.it + b.so + b.ki) - (a.it + a.so + a.ki)) / 1200) * 100) };
}

const SERIES = { msci_world: "equity", acwi: "acwi", schwellenlaender: "em", small_caps: "smallcap", sp500: "sp500", gold: "gold", anleihen: "bond", immobilien: "reit", bitcoin: "btc", tagesgeld: "cash", inflation: "cpi" };
export const ASSETS = Object.keys(SERIES);

/** Historische Jahresrenditen in Euro (vor 1999 D-Mark), nominal und real. */
export function history({ asset, from = 1970, to = 2025 }) {
	const key = SERIES[asset];
	if (!key) throw new Error(`Unbekannte Anlage. Erlaubt: ${ASSETS.join(", ")}`);
	const ys = HIST.years, ser = HIST.series[key], cpi = HIST.series.cpi;
	let g = 1, gr = 1, n = 0, worst = null, best = null, first = null;
	const years = [];
	for (let i = 0; i < ys.length; i++) {
		const y = ys[i];
		if (y < from || y > to || ser[i] === null || ser[i] === undefined) continue;
		if (first === null) first = y;
		const r = ser[i], real = (1 + r) / (1 + (cpi[i] || 0)) - 1;
		g *= 1 + r; gr *= 1 + real; n++;
		years.push({ jahr: y, rendite: r2(r * 100), real: r2(real * 100) });
		if (!worst || r < worst.r) worst = { jahr: y, r };
		if (!best || r > best.r) best = { jahr: y, r };
	}
	if (!n) return { asset, hinweis: "Keine Daten in diesem Zeitraum." };
	return {
		asset, von: first, bis: years[years.length - 1].jahr, jahre: n,
		durchschnittProJahr: r2((Math.pow(g, 1 / n) - 1) * 100),
		durchschnittRealProJahr: r2((Math.pow(gr, 1 / n) - 1) * 100),
		schlechtestesJahr: { jahr: worst.jahr, rendite: r2(worst.r * 100) },
		bestesJahr: { jahr: best.jahr, rendite: r2(best.r * 100) },
		jahreswerte: years.length <= 60 ? years : undefined,
		quelle: HIST.note || "history.js",
	};
}

export function crashes() {
	return SIM.CRASHES.map((c) => ({ id: c.id, name: c.name, rueckgang: Math.round(c.depth * 100), monateFall: c.fall, monateErholung: c.rec, beschreibung: c.sub }));
}

// Zufallszahlen wie auf der Website (mulberry32)
function rng(seed) {
	return () => {
		seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Vereinfachter Sparplan mit Entnahme (Näherung des Vermögensrechners): monatlich sparen, danach monatlich in heutiger
 * Kaufkraft entnehmen. Steuer bei Entnahme: Gewinnanteil × 70 % × 26,375 % (Aktien-ETF). Simulation: log-normale
 * Monatsrenditen mit t-verteilten Extrem-Monaten (5 Freiheitsgrade).
 */
export function plan(p) {
	const o = Object.assign({ start: 5000, rate: 300, dyn: 2, years: 37, ret: 6.5, vol: 13.5, ter: 0.2, inf: 2, w: 700, startAge: 30, endAge: 90, runs: 500, seed: 12345, etfTax: true }, p);
	const saveM = Math.round(o.years * 12), outM = Math.max(0, Math.round((o.endAge - o.startAge - o.years) * 12));
	const rNet = (o.ret - o.ter) / 100, inf = o.inf / 100;
	const infM = Math.pow(1 + inf, 1 / 12);
	const taxRate = o.etfTax ? 0.7 * 0.26375 : 0.26375;
	function run(mult) {
		let V = o.start, basis = o.start, P = 1, depM = null;
		let atRetire = 0;
		for (let m = 0; m < saveM + outM; m++) {
			P *= infM;
			if (m < saveM) {
				const c = o.rate * Math.pow(1 + o.dyn / 100, Math.floor(m / 12));
				V = V * mult(m) + c; basis += c;
				if (m === saveM - 1) atRetire = V;
			} else {
				V *= mult(m);
				const gross0 = o.w * P, gs = V > 0 ? Math.max(0, 1 - basis / V) : 0;
				const gross = gross0 / (1 - gs * taxRate); // brutto, damit netto die Entnahme ankommt
				if (V <= gross) { if (depM === null) depM = m; V = 0; basis = 0; continue; }
				basis -= (gross * basis) / V; V -= gross;
			}
		}
		return { atRetire, end: V, depM };
	}
	const mu = Math.log(1 + rNet) / 12;
	const det = run(() => Math.exp(mu));
	const sig = o.vol / 100 / Math.sqrt(12), NU = 5, tScale = Math.sqrt((NU - 2) / NU), rnd = rng(o.seed);
	const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
	const runs = Math.max(50, Math.min(2000, Math.round(o.runs)));
	const retire = [], ok = [];
	for (let r = 0; r < runs; r++) {
		const res = run(() => { const z = gauss(); let chi = 0; for (let k = 0; k < NU; k++) { const q = gauss(); chi += q * q; } return Math.exp(mu + sig * z * Math.sqrt(NU / chi) * tScale); });
		retire.push(res.atRetire);
		ok.push(res.depM === null);
	}
	retire.sort((a, b) => a - b);
	const defl = Math.pow(1 + inf, o.years);
	const q = (p) => Math.round(retire[Math.floor(p * (runs - 1))] / defl);
	return {
		annahmen: o,
		vermoegenBeiRentenbeginn: { durchschnittsverlaufNominal: Math.round(det.atRetire), durchschnittsverlaufHeutigeKaufkraft: Math.round(det.atRetire / defl), simulationHeutigeKaufkraft: { schlechte5Prozent: q(0.05), median: q(0.5), gute5Prozent: q(0.95) } },
		entnahme: { monatlichHeutigeKaufkraft: o.w, bisAlter: o.endAge, reichtImDurchschnittsverlauf: det.depM === null, reichtInSimulationenProzent: Math.round((ok.filter(Boolean).length / runs) * 100) },
		hinweis: "Näherung des Vermögensrechners (ohne gesetzliche Rente, ohne Crash-Folge, ohne Vorabpauschale). Genaue Werte zeigt die Seite, wenn du die Einstellungen dort setzt.",
	};
}

/** Kleinste Sparrate (in 25-€-Schritten), mit der die Entnahme in mindestens `ziel` % der Simulationen bis endAge reicht. */
export function rateFor(p, ziel = 90) {
	const okAt = (rate) => plan(Object.assign({}, p, { rate, runs: 300 })).entnahme.reichtInSimulationenProzent >= ziel;
	if (!okAt(5000)) return { sparrate: null, hinweis: "Auch 5.000 € im Monat reichen nicht. Längere Ansparzeit, niedrigere Entnahme oder späteres Ende prüfen." };
	let lo = 0, hi = 5000;
	for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; if (okAt(mid)) hi = mid; else lo = mid; }
	return { sparrate: Math.ceil(hi / 25) * 25, zielProzent: ziel, hinweis: "Näherung mit 300 Simulationen." };
}
