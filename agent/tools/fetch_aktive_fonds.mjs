// Aktiv gemanagte Fonds und Mischfonds: prüft Kandidaten-ISINs einzeln bei Finanzfluss und schreibt agent/data/fonds-aktiv.json.
// Nur Fonds, die Finanzfluss als aktiv gemanagten Fonds führt, kommen hinein. Aufruf: node agent/tools/fetch_aktive_fonds.mjs
import { writeFileSync } from "node:fs";
import { lookup } from "../lib/finanzfluss.mjs";

export const KANDIDATEN = {
	"mischfonds": { titel: "Vermögensverwaltende Mischfonds (aktiv)", isins: ["LU0323578657", "LU0599946893", "DE000A0X7541", "LU0136412771", "FR0010135103", "LU0323578491", "DE000A0YJMG1", "LU0360863863"] },
	"aktienfonds": { titel: "Aktienfonds weltweit und Europa (aktiv)", isins: ["LU0690375182", "DE0009781740", "LU0114760746", "LU0552385295", "DE0008476524", "FR0010148981", "LU0048578792"] },
	"dividendenfonds": { titel: "Dividendenfonds (aktiv)", isins: ["DE0009848119"] },
};
// Hinweise je Fonds (aus der Recherche)
export const NOTIZ = { LU0360863863: "regelbasiert (60 % Aktien, 25 % Anleihen, 15 % Rohstoffe, zweimal jährlich ausgeglichen), daher eher passiv; günstiger als typische Mischfonds", LU0552385295: "Fondswährung USD; eine währungsgesicherte EUR-Klasse ist LU0552385618" };

const out = { abgerufen: new Date().toISOString().slice(0, 10), quelle: "Finanzfluss Informer, einzeln abgerufen", klassen: {} };
for (const [id, k] of Object.entries(KANDIDATEN)) {
	const produkte = [];
	for (const isin of [...new Set(k.isins.map((x) => x.trim()).filter(Boolean))]) {
		try {
			const p = await lookup(isin);
			if (!p || p.gefunden === false) { console.log("✗", id, isin, "nicht gefunden"); continue; }
			if (!p.aktivGemanagt) { console.log("–", id, isin, p.name, "ist kein aktiver Fonds:", p.fondstyp); continue; }
			if (NOTIZ[isin]) p.notiz = NOTIZ[isin];
			produkte.push(p); console.log("✓", id, isin, p.name, "| TER", p.ter, "| AA", p.ausgabeaufschlag, "|", p.fondsvolumen, "|", (p.anlageklassen || []).join("/"));
		} catch (e) { console.log("!", id, isin, e.message); }
	}
	out.klassen[id] = { titel: k.titel, produkte };
}
writeFileSync(new URL("../data/fonds-aktiv.json", import.meta.url), JSON.stringify(out, null, 1));
console.log("geschrieben: agent/data/fonds-aktiv.json");
