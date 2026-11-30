// Erweiterte Produktliste: prüft Kandidaten-ISINs je Anlageklasse einzeln bei justETF und schreibt
// agent/data/etf-erweitert.json. Nur ISINs, die justETF als Fondsseite führt, kommen in die Liste.
// Aufruf: JUSTETF_PER_HOUR=300 node agent/tools/fetch_justetf.mjs   (dauert wegen Drosselung einige Minuten)
import { writeFileSync } from "node:fs";
import { lookup } from "../lib/justetf.mjs";

export const KANDIDATEN = {
	"usa": { titel: "USA und Nordamerika (S&P 500, Nasdaq-100, FTSE North America)", passt: /USA|Nordamerika/, isins: ["IE00BKX55R35", "IE00B5BMR087", "IE00BFMXXD54", "LU0490618542", "IE00B3XXRP09", "IE00B53SZB19", "IE00BFZXGZ54", "IE00BMFKG444"] },
	"europa": { titel: "Europa (MSCI Europe, STOXX Europe 600, FTSE Developed Europe)", passt: /Europa/, isins: ["IE00B4K48X80", "LU0908500753", "IE00BK5BQX27", "IE00BKX55T58", "LU0274209237"] },
	"esg-welt": { titel: "Welt mit Nachhaltigkeitsfilter (ESG/SRI)", passt: /Nachhaltig/, isins: ["IE00BHZPJ569", "IE00BYX2JD69", "IE00BZ02LR44", "IE00BFNM3J75", "LU1861134382"] },
	"dividenden": { titel: "Dividenden und Qualität weltweit", passt: /Dividend|Quality/, isins: ["IE00B8GKDB10", "IE00BCHWNQ94", "IE00B9CQXS71", "IE00BZ56RN96"] },
	"japan-pazifik": { titel: "Japan und Pazifik", passt: /Japan|Pazifik/, isins: ["IE00B4L5YX21", "IE00B52MJY50", "IE00BKX55R35", "LU0274209740"] },
	"inflationsanleihen": { titel: "Inflationsgeschützte Euro-Staatsanleihen", passt: /Inflation/, isins: ["IE00B0M62X26", "LU0290358224", "LU1650491282"] },
	"unternehmensanleihen": { titel: "Euro-Unternehmensanleihen (Investment Grade)", passt: /Unternehmensanleihen/, isins: ["IE00B3F81R35", "LU0478205379", "IE00BDBRDM35", "LU1437018168"] },
	"globale-anleihen": { titel: "Globale Anleihen (gemischt aus Staats- und Unternehmensanleihen)", passt: /Aggregat/, isins: ["IE00BDBRDM35", "IE00BG47KH54", "LU0942970103"] },
	"rohstoffe": { titel: "Rohstoffe breit gestreut", passt: /Rohstoffe/, isins: ["IE00BDFL4P12", "LU1829218749", "IE00BD6FTQ80", "DE000A0H0728"] },
	"infrastruktur": { titel: "Infrastruktur weltweit", passt: /Infrastruktur/, isins: ["IE00B1FZS467", "IE00BKWQ0K51", "LU1291109616", "IE00BZ0X9T58", "IE00BLRPRL42"] },
	"high-yield": { titel: "Hochzinsanleihen (High Yield)", passt: /High Yield|Hochzins/, isins: ["IE00B66F4759", "IE00BCRY6003", "LU1109942653", "IE00B5M4WH52", "IE00BYXYYM63"] },
	"em-anleihen": { titel: "Schwellenländer-Anleihen", passt: /Schwellen|Emerging/, isins: ["IE00B2NPKV68", "IE00BYXYYM63", "IE00B5M4WH52", "LU0378818131", "IE00BDDRF700"] },
	"kurzlaeufer": { titel: "Kurz laufende Euro-Anleihen (0–3 Jahre)", passt: /0-[1-3]|1-3|Kurz/, isins: ["IE00B3DKXQ41", "LU0290356871", "IE00B14X4Q57", "LU1650487413"] },
	"private-equity": { titel: "Börsennotiertes Private Equity", passt: /Private Equity|Beteiligung/, isins: ["IE00B1TXHL60", "DE000A0H0744", "IE00BLRPQH31"] },
	"mischfonds": { titel: "Fertige Mischungen (Aktien und Anleihen in einem Fonds)", passt: /./, isins: ["IE00BMVB5R75", "IE00BMVB5P51", "IE00BMVB5N38", "LU0397221945"] },
};

const out = { abgerufen: new Date().toISOString().slice(0, 10), quelle: "justETF-Profilseiten, einzeln abgerufen", klassen: {} };
for (const [id, k] of Object.entries(KANDIDATEN)) {
	const produkte = [];
	for (const isin of [...new Set(k.isins)]) {
		try {
			const p = await lookup(isin);
			// Nur passende Fonds: Anleihe-Fonds nicht doppelt in zwei Klassen mit falschem Schwerpunkt
			if (p && p.gefunden !== false && !k.passt.test(`${p.anlageschwerpunkt || ""} ${p.name || ""} ${p.index || ""}`)) console.log("–", id, isin, p.name, "passt nicht:", p.anlageschwerpunkt);
			else if (p && p.gefunden !== false) { produkte.push(p); console.log("✓", id, isin, p.name, "|", p.index, "|", p.ter, p.fondsgroesse); }
			else console.log("✗", id, isin, "nicht bei justETF");
		} catch (e) { console.log("!", id, isin, e.message); }
	}
	out.klassen[id] = { titel: k.titel, produkte };
}
writeFileSync(new URL("../data/etf-erweitert.json", import.meta.url), JSON.stringify(out, null, 1));
console.log("geschrieben: agent/data/etf-erweitert.json");
