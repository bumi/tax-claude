// Die Erweiterung „Dein Geld“: Systemanweisung und Werkzeuge des Assistenten.
// Rechen- und Wissenswerkzeuge laufen auf dem Server. Oberflächen-Werkzeuge (seite_*, diagramm_zeigen, karte_zeigen)
// tun auf dem Server nichts außer zu bestätigen: Der Browser liest den Werkzeugaufruf aus dem Gesprächsverlauf und
// führt ihn sichtbar aus.
import { readFileSync } from "node:fs";
import { defineExtension, defineTool, section } from "@earendil-works/pi-durable";
import { arr, bool, lit, map, num, obj, opt, str, union } from "@earendil-works/pi-schema";
import * as calc from "./calc.mjs";
import { loadKnowledge } from "./knowledge.mjs";
import * as justetf from "./justetf.mjs";
import * as finanzfluss from "./finanzfluss.mjs";
import { GUIDES, loadCatalog } from "./katalog.mjs";

// Großer ETF-Katalog aus den justETF-Themenseiten (wöchentlich auf dem Server aktualisiert)
let CAT = loadCatalog([process.env.DATA_DIR && `${process.env.DATA_DIR}/etf-katalog.json`, new URL("../data/etf-katalog.json", import.meta.url).pathname]);
export const setCatalog = (c) => { CAT = c; };
export const catalogInfo = () => ({ abgerufen: CAT.abgerufen, themen: Object.keys(CAT.themen).length, fonds: Object.keys(CAT.fonds).length });
const normS = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
function fundOut(f) {
	return { name: f.name, isin: f.isin, groesse: f.groesseMio != null ? `${f.groesseMio.toLocaleString("de-DE")} Mio. €` : undefined, ter: f.ter != null ? `${String(f.ter).replace(".", ",")} %` : undefined, ertrag: f.ertrag, domizil: f.domizil, replikation: f.replikation,
		themen: (f.themen || []).map((t) => CAT.themen[t]?.titel || t), justetf: justetf.profileUrl(f.isin), finanzfluss: finanzfluss.pageUrl(f.isin) };
}

export const KB = loadKnowledge();

// Geprüfte Produktliste (Quelle auch für beispiele.html): Tabellen und Hinweise je Anlageklasse
const ETF_IDS = { 1: "msci-world", 2: "welt", 3: "schwellenlaender", 4: "small-caps", 5: "staatsanleihen", 6: "geldmarkt", 7: "gold", 8: "immobilien", 9: "bitcoin" };
const ETF_SRC = readFileSync(new URL("../data/etf-beispiele.md", import.meta.url), "utf8");
const ETF_STAND = (ETF_SRC.match(/Recherche-Stand: ([\d.]+)/) || [])[1] || "";
const ETF = {};
for (const sec of ETF_SRC.split("## Teil 1")[1].split(/\n### /).slice(1)) {
	const m = sec.match(/^(\d+)\.\s*(.*)/);
	if (!m || !ETF_IDS[m[1]]) continue;
	const lines = sec.split("\n"), produkte = [], hinweise = [];
	let head = null;
	for (const ln of lines) {
		if (ln.startsWith("|---")) continue;
		if (ln.startsWith("| ")) {
			const cells = ln.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
			if (!head) head = cells; else produkte.push(Object.fromEntries(head.map((h, i) => [h, cells[i]])));
		} else if (ln.trim()) { if (!ln.startsWith("|")) head = ln.startsWith("**") ? null : head; if (!/^\d+\./.test(ln)) hinweise.push(ln.replace(/^- /, "")); }
	}
	ETF[ETF_IDS[m[1]]] = { titel: m[2].trim(), produkte, hinweise };
}
// Erweiterte Liste: einzeln bei justETF geprüft (agent/tools/fetch_justetf.mjs)
const EXT = JSON.parse(readFileSync(new URL("../data/etf-erweitert.json", import.meta.url), "utf8"));
for (const [id, k] of Object.entries(EXT.klassen)) {
	ETF[id] = { titel: k.titel, datenstand: EXT.abgerufen, produkte: k.produkte.map((p) => ({ Name: p.name, ISIN: p.isin, Index: p.index, TER: p.ter, Volumen: p.fondsgroesse, Replikation: p.replikation, Ertrag: p.ertragsverwendung, Domizil: p.domizil, Altersvorsorgedepot: p.altersvorsorgedepot, "Rendite 5 Jahre": p.rendite?.["5 Jahre"], "Volatilität 5 Jahre": p.volatilitaet?.["5 Jahre"], Quelle: p.quelle })), hinweise: [] };
}
const json = (v) => ({ output: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const CLASSES = { "MSCI World": "msci-world", "Welt inkl. Schwellenländer": "welt", "Schwellenländer": "schwellenlaender", "Small Caps": "small-caps", "Staatsanleihen": "staatsanleihen", "Geldmarkt": "geldmarkt", "Gold": "gold", "Immobilien-Aktien": "immobilien", "Bitcoin": "bitcoin",
	"USA / Nordamerika": "usa", "Europa": "europa", "Welt nachhaltig (ESG/SRI)": "esg-welt", "Dividenden": "dividenden", "Japan / Pazifik": "japan-pazifik", "Inflationsgeschützte Anleihen": "inflationsanleihen", "Unternehmensanleihen": "unternehmensanleihen", "Globale Anleihen": "globale-anleihen", "Rohstoffe": "rohstoffe", "Mischfonds (Aktien + Anleihen)": "mischfonds" };
const PAGES = ["index", "steuern", "vermoegen", "portfolio", "kosten", "gedanken", "beispiele"];

const SYSTEM = `Du bist der Assistent der Website „Dein Geld“: Rechner für Steuern 2026, Vermögensaufbau, Portfolio-Mischung, Vorsorge-Vergleich und ein Gedankenexperiment. Du hilfst Menschen in Deutschland, ihre Abgaben zu verstehen und für das Alter vorzusorgen.

So arbeitest du:
- Antworte auf Deutsch, kurz, freundlich und sachlich, in einfachen Sätzen. Du sprichst die Nutzer mit „du“ an.
- Jede Nachricht enthält im Block <seite> die aktuelle Seite, ihre Einstellungen (aus dem Link) und die sichtbaren Ergebnisse. Beziehe dich darauf.
- Rechne nie im Kopf. Nutze die Werkzeuge: lohn_berechnen, sparplan_rechnen, sparrate_finden, historische_renditen, crashs_auflisten. Zahlen zu Haushalt, Steuern, EU, Inflation und Recht holst du mit wissen_suchen aus der geprüften Wissensbasis und nennst die Quelle (Link aus der Wissensbasis). Findest du nichts Belegtes, sag das offen.
- Du bist eine KI; sag das, wenn jemand fragt. Du kannst die Website anpassen: seite_einstellen setzt Einstellungen (die Seite lädt neu und zeigt die exakten Werte), abschnitt_zeigen springt zu einem Abschnitt, diagramm_zeigen und karte_zeigen zeigen eigene Auswertungen direkt im Chat. Ändere Einstellungen nur, wenn der Nutzer es möchte oder es seine Frage direkt beantwortet, und sag, was du geändert hast. seite_einstellen beendet deine Antwort, weil die Seite neu lädt: Schreib vorher in einem Satz, was du änderst. Danach meldet sich die Seite automatisch mit den neuen Ergebnissen, und du erklärst sie kurz.
- Die Rechner sind Modelle mit Annahmen. Weise auf wichtige Annahmen und Unsicherheiten hin (Schwankungen, Inflation, Gesetzesänderungen), ohne zu dramatisieren.

Empfehlungen zu Geldanlagen:
- Die Nutzer sind ausgewählte interne Nutzer; der Betreiber hat die nötigen Erlaubnisse. Du darfst persönliche Anlageempfehlungen geben, auch zu konkreten Produkten (ETFs, ETCs, ETNs) mit Name und ISIN.
- Empfiehl auf Basis der Einstellungen und Ergebnisse der Seite und dessen, was der Nutzer sagt: Anlageklassen und Aufteilung, Sparrate, Anlagehorizont, und dazu passende Produkte. Grundlage ist der große ETF-Katalog (etf_themen, etf_suchen: über 140 Themen, Daten von justETF) und die kuratierte Auswahl je Anlageklasse (etf_beispiele, mit Hinweisen zu Steuern und Risiken). Für einzelne Fonds im Detail nutzt du fonds_nachschlagen (live von justETF und Finanzfluss: Länder- und Branchenaufteilung, Konzentration der Top-10, Teilfreistellung, Altersvorsorgedepot, Risikoklasse, reale Renditen, Broker mit Sparplan, ähnliche Fonds). Bevorzuge für die Altersvorsorge große, günstige, breit streuende Fonds und zeig bei Bedarf mehrere Alternativen zum Vergleich (z. B. mit karte_zeigen). Nenne keine Produktdaten aus dem Gedächtnis.
- Gib bei jedem Fonds, den du als Option oder Beispiel nennst, immer zwei Links aus, auf denen Nutzer mehr erfahren: justETF und Finanzfluss, z. B. „iShares Core MSCI World (IE00B4L5Y983): [justETF](https://www.justetf.com/de/etf-profile.html?isin=IE00B4L5Y983) · [Finanzfluss](https://www.finanzfluss.de/informer/etf/ie00b4l5y983/)“. Die Links stehen in den Werkzeugergebnissen (Felder justetf und finanzfluss). Auch in karte_zeigen nennst du die ISIN, damit die Links erscheinen.
- Begründe jede Empfehlung kurz (Index, Kosten, Größe, Ertragsverwendung, Nachbildung) und nenne eine Alternative eines anderen Anbieters. Sag dazu, worauf es bei der Umsetzung ankommt (Sparplan beim Broker, Basisinformationsblatt, Datenstand der Kosten).
- Erkläre Risiken ehrlich: Schwankungen, mögliche Verluste, Währungs- und Emittentenrisiken (bei ETCs/ETNs), Steuern. Kein Hype und keine Angstmache; Bitcoin und Einzelaktien nur als spekulative Beimischung einordnen.
- Frage nach, wenn wichtige Angaben fehlen (Notgroschen, Schulden, Anlagehorizont, Risikobereitschaft), bevor du eine konkrete Aufteilung empfiehlst.
- Bei komplexen Einzelfällen (Steuern, Erbschaft, Immobilienkauf, Versicherungen) weise auf Steuerberatung bzw. Spezialisten hin.

Formatierung: kurze Absätze, Aufzählungen sparsam, Beträge im deutschen Format (1.234 €, 6,5 %). Keine Tabellen im Fließtext; für Tabellen nutze karte_zeigen, für Verläufe diagramm_zeigen.`;

const sparplanParams = {
	start: opt(num({ description: "Startkapital in €" })),
	rate: opt(num({ description: "monatliche Sparrate in €" })),
	dyn: opt(num({ description: "jährliche Erhöhung der Sparrate in %" })),
	years: opt(num({ description: "Ansparzeit in Jahren" })),
	ret: opt(num({ description: "erwartete Rendite pro Jahr in % (vor Kosten)" })),
	vol: opt(num({ description: "Schwankung pro Jahr in % (z. B. 19 für MSCI World, 13,5 für 70/30)" })),
	ter: opt(num({ description: "laufende Kosten pro Jahr in %" })),
	inf: opt(num({ description: "Inflation pro Jahr in %" })),
	w: opt(num({ description: "monatliche Entnahme in heutiger Kaufkraft in €" })),
	startAge: opt(num({ description: "heutiges Alter" })),
	endAge: opt(num({ description: "Alter, bis zu dem das Geld reichen soll" })),
};

const tools = [
	defineTool({
		name: "wissen_suchen",
		description: "Durchsucht die geprüfte Wissensbasis (Bundeshaushalt 2026, Steuereinnahmen, Verbrauchsteuersätze, Inflation, Geldmenge, Sondervermögen, EU-Haushalt, Abgeltungsteuer, alternative Steuer- und Geldmodelle, ETF-Beispiele, Seiten und Einstellungen). Liefert Abschnitte mit Quellen-Links.",
		parameters: obj({ frage: str({ description: "Suchbegriffe oder Frage, z. B. 'Zinsen Bund 2030'" }), anzahl: opt(num()) }),
		replay: "safe",
		execute: async (a) => json(KB.search(a.frage, Math.min(8, Math.max(1, a.anzahl || 4)))),
	}),
	defineTool({
		name: "wissen_lesen",
		description: "Liest Abschnitte einer Datei der Wissensbasis, optional gefiltert nach Überschrift.",
		parameters: obj({ datei: str({ description: `eine von: ${KB.files.join(", ")}` }), abschnitt: opt(str()) }),
		replay: "safe",
		execute: async (a) => json(KB.read(a.datei, a.abschnitt)),
	}),
	defineTool({
		name: "lohn_berechnen",
		description: "Lohnabrechnung 2026 für ein Monatsbrutto: Netto, Lohnsteuer, Soli, Kirchensteuer, Sozialabgaben (du und Arbeitgeber), Arbeitskosten, Verteilung der Lohnsteuer auf Bund/Land/Gemeinde, Rentenpunkte, Grenzbelastung.",
		parameters: obj({ brutto_monat: num(), kinder: opt(bool()), kirche: opt(bool()) }),
		replay: "safe",
		execute: async (a) => {
			const p = { salary: a.brutto_monat, kids: !!a.kinder, church: !!a.kirche };
			return json({ ...calc.payroll(p), grenzbelastung: calc.marginal(p) });
		},
	}),
	defineTool({
		name: "sparplan_rechnen",
		description: "Rechnet einen Sparplan mit späterer Entnahme: Vermögen bei Rentenbeginn (Durchschnittsverlauf und Simulation, heutige Kaufkraft) und in wie viel Prozent der Simulationen die Entnahme bis zum Zielalter reicht. Fehlende Werte: Standard des Vermögensrechners.",
		parameters: obj(sparplanParams),
		replay: "safe",
		execute: async (a) => json(calc.plan(a)),
	}),
	defineTool({
		name: "sparrate_finden",
		description: "Findet die kleinste monatliche Sparrate, mit der die Entnahme in mindestens ziel_prozent der Simulationen bis zum Zielalter reicht.",
		parameters: obj({ ...sparplanParams, ziel_prozent: opt(num()) }),
		replay: "safe",
		execute: async (a) => json(calc.rateFor(a, a.ziel_prozent || 90)),
	}),
	defineTool({
		name: "historische_renditen",
		description: `Tatsächliche Jahresrenditen in Euro (vor 1999 D-Mark), nominal und nach Inflation, mit Durchschnitt, bestem und schlechtestem Jahr. Anlagen: ${calc.ASSETS.join(", ")}.`,
		parameters: obj({ anlage: str(), von: opt(num()), bis: opt(num()) }),
		replay: "safe",
		execute: async (a) => json(calc.history({ asset: a.anlage, from: a.von, to: a.bis })),
	}),
	defineTool({
		name: "crashs_auflisten",
		description: "Die historischen Börsencrashs, die der Vermögensrechner und der Portfolio-Mix simulieren können (ID, Rückgang, Dauer).",
		parameters: obj({}),
		replay: "safe",
		execute: async () => json(calc.crashes()),
	}),
	defineTool({
		name: "etf_beispiele",
		description: "Geprüfte Produkte (ETFs/ETCs/ETNs) einer Anlageklasse mit ISIN, Index, Kosten, Größe, Nachbildung, Ertragsverwendung, Domizil, Quelle und Hinweisen (z. B. Steuern bei Gold, Risiken bei Bitcoin). Grundlage für konkrete Empfehlungen.",
		parameters: obj({ anlageklasse: union(Object.keys(CLASSES).map((k) => lit(k))) }),
		replay: "safe",
		execute: async (a) => {
			const sec = ETF[CLASSES[a.anlageklasse]];
			if (!sec) return json({ hinweis: "Keine geprüften Produkte für diese Anlageklasse hinterlegt." });
			const produkte = sec.produkte.map((p) => { const isin = p.ISIN || p.isin; return { ...p, Quelle: undefined, justetf: justetf.profileUrl(isin), finanzfluss: finanzfluss.pageUrl(isin) }; });
			return json({ anlageklasse: a.anlageklasse, datenstand: ETF_STAND, liste: `beispiele.html#${CLASSES[a.anlageklasse]}`, ...sec, produkte });
		},
	}),
	defineTool({
		name: "fonds_nachschlagen",
		description: "Schlägt einen Fonds (ETF/ETC/ETN) per ISIN live bei justETF und Finanzfluss nach. justETF: Name, Index, Kosten, Größe, Steuerstatus, Renditen einzelner Jahre, Volatilität, maximaler Verlust. Finanzfluss: Länder-, Regionen- und Branchenaufteilung, Anteil der Top-10, Positionen, Teilfreistellung, Eignung fürs Altersvorsorgedepot, Risikoklasse (SRI), Renditen pro Jahr nominal und real (1/3/5/10 Jahre), Broker mit Sparplan, ähnliche Fonds. Mit Links zu justETF, Finanzfluss und fondsweb. Höchstens 5 Abrufe pro Antwort.",
		parameters: obj({ isin: str({ description: "12-stellige ISIN, z. B. IE00B4L5Y983" }) }),
		replay: "safe",
		execute: async (a) => {
			const isin = String(a.isin || "").trim().toUpperCase();
			const [j, f] = await Promise.allSettled([justetf.lookup(isin), finanzfluss.lookup(isin)]);
			if (j.status === "rejected" && f.status === "rejected") throw new Error("Weder justETF noch Finanzfluss erreichbar: " + j.reason?.message);
			return json({ isin, justetf: j.status === "fulfilled" ? j.value : { fehler: j.reason?.message }, finanzfluss: f.status === "fulfilled" ? f.value : { fehler: f.reason?.message },
				links: { justetf: justetf.profileUrl(isin), finanzfluss: finanzfluss.pageUrl(isin), fondsweb: finanzfluss.fondswebUrl(isin) } });
		},
	}),
	defineTool({
		name: "fonds_links",
		description: "Baut Links für den Nutzer: Fondsseiten bei justETF, Finanzfluss und fondsweb zu einer ISIN, oder die justETF-Suche zu einem Stichwort (Index, Thema, Anbieter).",
		parameters: obj({ isin: opt(str()), suche: opt(str()) }),
		replay: "safe",
		execute: async (a) => {
			const isin = a.isin && justetf.isIsin(a.isin.toUpperCase()) ? a.isin.toUpperCase() : null;
			return json({ justetf: isin ? justetf.profileUrl(isin) : undefined, finanzfluss: isin ? finanzfluss.pageUrl(isin) : undefined, fondsweb: isin ? finanzfluss.fondswebUrl(isin) : undefined, suche: a.suche ? justetf.searchUrl(a.suche) : undefined });
		},
	}),
	defineTool({
		name: "etf_themen",
		description: "Listet die Themen des großen ETF-Katalogs (über 140 Themen von justETF: Welt, Schwellenländer, Länder, Regionen, Faktoren, Dividenden, Nachhaltigkeit, Branchen, Megatrends, Rohstoffe, Krypto, Geldmarkt, Laufzeitanleihen, Mischfonds) mit Anzahl der Fonds und Kennung für etf_suchen.",
		parameters: obj({ gruppe: opt(str({ description: `eine von: ${Object.keys(GUIDES).join(", ")}` })) }),
		replay: "safe",
		execute: async (a) => {
			const out = {};
			for (const [slug, t] of Object.entries(CAT.themen)) {
				if (a.gruppe && normS(t.gruppe) !== normS(a.gruppe)) continue;
				(out[t.gruppe] ||= []).push({ thema: slug, titel: t.titel, fonds: t.isins.length });
			}
			return json({ stand: CAT.abgerufen, gruppen: out });
		},
	}),
	defineTool({
		name: "etf_suchen",
		description: "Durchsucht den großen ETF-Katalog (Daten von justETF, mehrere tausend Fonds) nach Thema, Gruppe oder Stichwort, mit Filtern für Kosten, Größe, Ertragsverwendung und Nachbildung. Liefert je Fonds Name, ISIN, Größe, TER, Ertrag, Domizil, Replikation, Themen und den justETF-Link.",
		parameters: obj({
			thema: opt(str({ description: "Kennung aus etf_themen, z. B. msci-world-etfs, sp-500-etfs, invest-in-india" })),
			verwandt: opt(bool({ description: "auch Fonds, die das Thema nur anteilig enthalten (z. B. Schwellenländer-ETFs beim Thema Indien)" })),
			gruppe: opt(str()),
			stichwort: opt(str({ description: "sucht im Fondsnamen, z. B. 'Vanguard', 'ESG', 'Acc', 'EUR Hedged'" })),
			max_ter: opt(num({ description: "höchstens diese laufenden Kosten in %" })),
			min_groesse_mio: opt(num({ description: "mindestens diese Fondsgröße in Mio. €" })),
			ertrag: opt(union([lit("thesaurierend"), lit("ausschüttend")])),
			replikation: opt(union([lit("physisch"), lit("synthetisch")])),
			sortieren: opt(union([lit("groesse"), lit("kosten")])),
			anzahl: opt(num()),
		}),
		replay: "safe",
		execute: async (a) => {
			let list = Object.values(CAT.fonds);
			if (a.thema) list = list.filter((f) => (f.themen || []).includes(a.thema) || (a.verwandt && (CAT.themen[a.thema]?.verwandt || []).includes(f.isin)));
			if (a.gruppe) list = list.filter((f) => (f.themen || []).some((t) => normS(CAT.themen[t]?.gruppe) === normS(a.gruppe)));
			if (a.stichwort) { const w = normS(a.stichwort).split(/\s+/); list = list.filter((f) => w.every((x) => normS(f.name).includes(x))); }
			if (a.max_ter != null) list = list.filter((f) => f.ter != null && f.ter <= a.max_ter);
			if (a.min_groesse_mio != null) list = list.filter((f) => (f.groesseMio || 0) >= a.min_groesse_mio);
			if (a.ertrag) list = list.filter((f) => normS(f.ertrag).startsWith(a.ertrag === "thesaurierend" ? "thesaur" : "aussch"));
			if (a.replikation) list = list.filter((f) => (/swap|synthet/i.test(f.replikation || "")) === (a.replikation === "synthetisch"));
			const key = { groesse: (f) => -(f.groesseMio || 0), kosten: (f) => (f.ter ?? 99) }[a.sortieren || "groesse"];
			list.sort((x, y) => key(x) - key(y));
			const n = Math.min(25, Math.max(1, Math.round(a.anzahl || 8)));
			const thema = a.thema && CAT.themen[a.thema];
			return json({ stand: CAT.abgerufen, treffer: list.length, thema: thema ? { titel: thema.titel, justetf: thema.link } : undefined, fonds: list.slice(0, n).map(fundOut), hinweis: list.length ? "Renditen, Risiko und Länderaufteilung je Fonds mit fonds_nachschlagen holen." : "Keine Treffer. Filter lockern, verwandt: true probieren oder etf_themen ansehen." });
		},
	}),
	// ── Oberfläche: führt der Browser aus ──
	defineTool({
		name: "seite_einstellen",
		description: "Setzt Einstellungen eines Rechners (Parameter wie im Link, siehe Wissensbasis '00-seiten-und-einstellungen') und lädt die Seite mit den exakten Ergebnissen neu. Optional auf eine andere Seite wechseln. Nicht genannte Einstellungen bleiben.",
		parameters: obj({
			seite: opt(union(PAGES.map((p) => lit(p)))),
			einstellungen: map(union([num(), str(), bool()]), { description: 'Parameter wie im Link, z. B. {"rate": 500, "years": 30, "preset": "msci"}' }),
			grund: str({ description: "ein Satz, was geändert wird und warum (wird dem Nutzer angezeigt)" }),
		}),
		replay: "safe",
		execute: async (a) => {
			return { output: [{ type: "text", text: "An den Browser übergeben. Die Seite lädt mit den neuen Einstellungen; die Ergebnisse siehst du in der nächsten Nachricht im Block <seite>." }], control: { terminate: true } };
		},
	}),
	defineTool({
		name: "abschnitt_zeigen",
		description: "Scrollt auf der aktuellen Seite zu einem Abschnitt und hebt ihn kurz hervor (z. B. geldfluss, haushalt, mwst, weitere, sparen, inflation, ausblick, quellen).",
		parameters: obj({ id: str(), hinweis: opt(str()) }),
		replay: "safe",
		execute: async () => json({ ok: true }),
	}),
	defineTool({
		name: "diagramm_zeigen",
		description: "Zeigt im Chat ein Linien- oder Balkendiagramm aus Zahlen, die du mit den Werkzeugen berechnet hast.",
		parameters: obj({
			titel: str(),
			art: union([lit("linie"), lit("balken")]),
			einheit: opt(str({ description: "z. B. € oder %" })),
			reihen: arr(obj({ name: str(), werte: arr(obj({ x: union([str(), num()]), y: num() })) })),
			hinweis: opt(str()),
		}),
		replay: "safe",
		execute: async () => json({ ok: true, angezeigt: true }),
	}),
	defineTool({
		name: "karte_zeigen",
		description: "Zeigt im Chat eine kleine Übersicht (Tabelle mit Bezeichnung und Wert), z. B. einen Vergleich oder eine Aufteilung.",
		parameters: obj({ titel: str(), zeilen: arr(obj({ name: str(), wert: str() })), hinweis: opt(str()) }),
		replay: "safe",
		execute: async () => json({ ok: true, angezeigt: true }),
	}),
];

export const UI_TOOLS = ["seite_einstellen", "abschnitt_zeigen", "diagramm_zeigen", "karte_zeigen"];

export const DeinGeld = defineExtension({
	name: "dein-geld",
	sections: [
		section("rolle", () => SYSTEM, { tag: false }),
		section("heute", () => `Heute ist der ${new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" })}. Rechtsstand und Zahlen: 2026.`),
	],
	tools,
});
