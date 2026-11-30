// Einzelne Fonds live bei justETF nachschlagen (öffentliche Profilseite, robots.txt erlaubt sie).
// Nur einzelne Abrufe auf Anfrage, mit 24-Stunden-Zwischenspeicher und Drosselung – kein Massenabruf.
const BASE = "https://www.justetf.com/de/etf-profile.html?isin=";
const UA = "Mozilla/5.0 (compatible; DeinGeld-Assistent/1.0)";
const TTL = 24 * 3600_000, MIN_GAP = 1500, PER_HOUR = Number(process.env.JUSTETF_PER_HOUR || 60);
const cache = new Map();
let lastAt = 0, chain = Promise.resolve(), stamps = [];

export const profileUrl = (isin) => BASE + encodeURIComponent(isin);
export const searchUrl = (q) => "https://www.justetf.com/de/search.html?search=ETFS&query=" + encodeURIComponent(q);
export const isIsin = (s) => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(String(s || ""));

function decode(s) {
	return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

/** Zerlegt die Profilseite in Felder. Exportiert für Tests. */
export function parseProfile(page, isin) {
	const title = decode((page.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").trim();
	const body = page.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "");
	const text = decode(body.replace(/<[^>]+>/g, " | ")).replace(/\s+/g, " ").replace(/(\|\s*)+/g, "| ");
	const after = (label, n = 1) => {
		const i = text.indexOf(label + " | ");
		if (i < 0) return undefined;
		return text.slice(i + label.length + 3).split(" | ").slice(0, n).join(" ").trim() || undefined;
	};
	const name = title.split(" | ")[0].trim();
	if (!name || !text.includes(isin)) return null; // unbekannte ISIN: justETF zeigt dann keine Fondsseite
	const pct = (label) => { const v = after(label); return v && /^[+-]?\d/.test(v) ? v : undefined; };
	const years = {};
	const ym = text.match(/Seit Auflage \(MAX\) \| [^|]+\| ((?:\d{4} \| [+-]?[\d.,]+% \| )+)/);
	if (ym) for (const m of ym[1].matchAll(/(\d{4}) \| ([+-]?[\d.,]+%)/g)) years[m[1]] = m[2];
	const repl = after("Replikationsmethode", 5);
	return {
		name, isin,
		wkn: after("WKN"), ticker: after("Ticker"),
		index: (text.match(/\| Index \| ([^|]+)\| Anlageschwerpunkt/) || [])[1]?.trim(), anlageschwerpunkt: after("Anlageschwerpunkt"),
		ter: after("Gesamtkostenquote (TER)"),
		fondsgroesse: after("Fondsgröße", 2),
		replikation: repl ? repl.replace(/\s*\(\s*/, " (").replace(/\s*\)\s*.*$/, ")").replace(/ \($/, "") : undefined,
		struktur: after("Rechtliche Struktur"),
		nachhaltig: after("Nachhaltigkeit"),
		waehrung: after("Fondswährung"), waehrungsgesichert: after("Währungsgesichert"),
		auflage: after("Auflagedatum/ Handelsbeginn") || after("Auflagedatum"),
		ertragsverwendung: after("Ausschüttung") || after("Ertragsverwendung"),
		domizil: after("Fondsdomizil"), anbieter: (text.match(/Fondsdomizil \| [^|]+\| Anbieter \| ([^|]+)/) || [])[1]?.trim(),
		steuerDeutschland: (text.match(/Deutschland \| ([^|]*Teilfreistellung[^|]*)/) || [])[1]?.trim(),
		altersvorsorgedepot: (text.match(/Zulässig für Altersvorsorgedepot \| (Ja|Nein)/) || [])[1],
		sparplanfaehig: text.includes("Sparplanfähig") ? "laut justETF ja" : undefined,
		rendite: { "1 Jahr": pct("1 Jahr"), "3 Jahre": pct("3 Jahre"), "5 Jahre": pct("5 Jahre"), seitAuflage: pct("Seit Auflage (MAX)"), jahre: Object.keys(years).length ? years : undefined },
		volatilitaet: { "1 Jahr": pct("Volatilität 1 Jahr"), "3 Jahre": pct("Volatilität 3 Jahre"), "5 Jahre": pct("Volatilität 5 Jahre") },
		maxDrawdown: { "1 Jahr": pct("Maximum Drawdown 1 Jahr"), "3 Jahre": pct("Maximum Drawdown 3 Jahre"), "5 Jahre": pct("Maximum Drawdown 5 Jahre") },
		quelle: profileUrl(isin),
		abgerufen: new Date().toISOString().slice(0, 10),
		hinweis: "Daten von justETF (Renditen in EUR, inkl. Ausschüttungen). Vor dem Kauf aktuelle Angaben und Basisinformationsblatt prüfen.",
	};
}

/** Profil eines Fonds abrufen (gecacht, gedrosselt). */
export function lookup(isin) {
	isin = String(isin || "").trim().toUpperCase();
	if (!isIsin(isin)) return Promise.reject(new Error("Keine gültige ISIN"));
	const hit = cache.get(isin);
	if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.value);
	const job = chain.then(async () => {
		const again = cache.get(isin);
		if (again && Date.now() - again.at < TTL) return again.value;
		stamps = stamps.filter((t) => Date.now() - t < 3600_000);
		if (stamps.length >= PER_HOUR) throw new Error("Zu viele Abfragen bei justETF in kurzer Zeit. Bitte später erneut versuchen oder den Link öffnen: " + profileUrl(isin));
		const wait = lastAt + MIN_GAP - Date.now();
		if (wait > 0) await new Promise((r) => setTimeout(r, wait));
		lastAt = Date.now(); stamps.push(lastAt);
		const res = await fetch(profileUrl(isin), { headers: { "User-Agent": UA, "Accept-Language": "de-DE" }, signal: AbortSignal.timeout(12_000) });
		if (!res.ok) throw new Error(`justETF antwortet mit ${res.status}`);
		const value = parseProfile(await res.text(), isin) || { isin, gefunden: false, quelle: profileUrl(isin), hinweis: "justETF führt diese ISIN nicht (kein ETF/ETC oder unbekannt)." };
		cache.set(isin, { at: Date.now(), value });
		if (cache.size > 500) cache.delete(cache.keys().next().value);
		return value;
	});
	chain = job.catch(() => {});
	return job;
}
