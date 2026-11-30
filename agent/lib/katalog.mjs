// ETF-Katalog aus den Themen-Seiten von justETF („Die besten …-ETFs“): je Thema eine Seite mit allen ETFs
// samt ISIN, Fondsgröße, TER, Ertragsverwendung, Domizil, Replikation und Renditen. Ein Abruf je Thema,
// gedrosselt; keine Einzelabrufe je Fonds. Verlinkt wird immer auf justETF.
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";

const UA = "Mozilla/5.0 (compatible; DeinGeld-Assistent/1.0)";
export const guideUrl = (slug) => `https://www.justetf.com/de/how-to/${slug}.html`;
export const profileUrl = (isin) => `https://www.justetf.com/de/etf-profile.html?isin=${isin}`;

// Themen-Seiten nach Gruppen (gehebelte, Short-, Buffer- und Covered-Call-ETFs bewusst ausgelassen)
export const GUIDES = {
	"Welt": ["msci-world-etfs", "msci-acwi-etfs", "msci-acwi-imi-etfs", "ftse-all-world-etfs", "ftse-developed-etfs", "invest-worldwide", "invest-in-developed-markets", "msci-world-ew-etfs", "msci-world-ex-usa-etfs"],
	"Schwellenländer": ["msci-emerging-markets-etfs", "ftse-emerging-etfs", "invest-in-emerging-markets", "invest-in-china", "invest-in-india", "invest-in-taiwan", "invest-in-south-korea", "invest-in-brazil", "invest-in-latin-america", "invest-in-mexico", "invest-in-indonesia", "invest-in-south-africa", "invest-in-saudi-arabia", "invest-in-turkey", "invest-in-eastern-europe", "invest-in-poland", "invest-in-greece", "invest-in-africa"],
	"USA und Nordamerika": ["sp-500-etfs", "sp-500-ew-etfs", "msci-usa-etfs", "nasdaq-100-etfs", "dow-jones-industrial-average-etfs", "invest-in-us", "invest-in-north-america", "invest-in-canada", "russell-2000-etfs", "mid-cap-etfs-usa", "small-cap-etfs-usa"],
	"Europa": ["msci-europe-etfs", "stoxx-europe-600-etfs", "msci-emu-etfs", "euro-stoxx-50-etfs", "invest-in-europe", "invest-in-eurozone", "dax-etfs", "mdax-etfs", "invest-in-germany", "cac-40-etfs", "invest-in-france", "ftse-100-etfs", "invest-in-uk", "ftse-mib-etfs", "invest-in-italy", "invest-in-spain", "invest-in-netherlands", "invest-in-switzerland", "invest-in-austria", "mid-cap-etfs-europe", "small-cap-etfs-europe"],
	"Asien-Pazifik": ["msci-japan-etfs", "nikkei-225-etfs", "jpx-nikkei-400-etfs", "invest-in-japan", "invest-in-asia-pacific", "invest-in-australia"],
	"Faktoren und Dividenden": ["dividend-etfs-world", "dividend-etfs-europe", "dividend-etfs-germany", "euro-stoxx-select-dividend-30-etfs", "stoxx-global-select-dividend-100-etfs", "invest-in-quality-etfs", "invest-in-value-etfs", "invest-in-momentum-etfs", "invest-in-low-volatility-etfs", "invest-in-size-factor-etfs", "invest-in-multi-factor-etfs", "invest-in-moat", "invest-in-buyback"],
	"Nachhaltig": ["invest-in-social-responsibility-world", "invest-in-social-responsibility-europe", "invest-in-climate-change", "invest-in-clean-energy", "invest-in-gender-equality", "invest-islamic", "invest-in-water", "invest-in-carbon-credits"],
	"Branchen": ["invest-in-information-technology", "invest-in-health-care", "invest-in-financials", "invest-in-industrials", "invest-in-consumer-staples", "invest-in-consumer-discretionary", "invest-in-communication-services", "invest-in-energy", "invest-in-materials", "invest-in-utilities", "invest-in-real-estate", "invest-in-biotech", "invest-in-semiconductors", "invest-in-defense"],
	"Themen": ["invest-in-artificial-intelligence", "invest-in-robotics", "invest-in-cyber-security", "invest-in-cloud-technology", "invest-in-digitalisation", "invest-in-ecommerce", "invest-in-fintech", "invest-in-blockchain", "invest-in-battery-technology", "invest-in-hydrogen", "invest-in-mobility", "invest-in-space", "invest-in-quantum-computing", "invest-in-innovation", "invest-in-ageing-population", "invest-in-future-food", "invest-in-luxury-goods", "invest-in-metaverse", "invest-in-e-sports", "invest-in-ipo", "invest-in-private-equity", "invest-in-mlp", "invest-in-uranium"],
	"Rohstoffe und Edelmetalle": ["gold-etfs", "silver-etfs", "invest-in-precious-metals", "invest-in-goldmines", "invest-in-commodities", "invest-in-industrial-metals", "invest-in-copper", "invest-in-oil", "invest-in-natural-gas", "invest-in-wheat", "invest-in-wood"],
	"Krypto": ["invest-in-bitcoin", "invest-in-ethereum", "invest-in-crypto"],
	"Anleihen, Geldmarkt, Mischfonds": ["invest-in-moneymarket", "invest-in-maturity-bonds", "invest-in-multi-asset-etfs", "invest-in-active-etfs"],
};

const decode = (s) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
const num = (s) => { const m = String(s || "").replace(/\./g, "").replace(",", ".").match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };

/** Zerlegt eine Themen-Seite: Titel und alle Fonds mit Kennzahlen. */
export function parseGuide(html) {
	const title = decode((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "");
	const funds = new Map(), core = new Set(), related = new Set();
	const get = (isin) => { if (!funds.has(isin)) funds.set(isin, { isin, rendite: {}, jahre: {} }); return funds.get(isin); };
	for (const t of html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)) {
		const body = t[1];
		// Abschnitt der Tabelle: „… mit Indien-Anteil“ oder „Indizes auf …“ sind nur verwandte Fonds, nicht das Thema selbst
		const before = html.slice(Math.max(0, t.index - 20000), t.index);
		const heads2 = [...before.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/g)].map((h) => decode(h[1]));
		const section = heads2[heads2.length - 1] || "";
		const isRelated = /-Anteil|Indizes auf (den|Aktien der)/.test(section);
		const heads = [...body.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((h) => decode(h[1]));
		if (!heads.length) continue;
		const kind = heads.some((h) => /Fondsgröße/.test(h)) ? "basis" : heads.some((h) => /^\d{4}\s?in %/.test(h)) ? "jahre" : heads.some((h) => /Monat|Jahr/.test(h)) ? "rendite" : null;
		if (!kind) continue;
		for (const r of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
			const isin = (r[1].match(/isin=([A-Z]{2}[A-Z0-9]{9}[0-9])/) || [])[1];
			if (!isin) continue;
			const cells = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => decode(c[1]));
			const f = get(isin);
			if (kind === "basis") (isRelated ? related : core).add(isin);
			// Spalten über die Überschriften zuordnen; die erste Überschrift ist der Name, leere Spalten (Checkbox) fallen weg
			const named = cells.filter((c, i) => i === 0 || c !== "");
			if (kind === "basis") {
				// ETF | ISIN | Fondsgröße | TER | Ertragsverwendung | Fondsdomizil | Replikation
				const name = cells.find((c) => c && !/^[A-Z]{2}[A-Z0-9]{10}$/.test(c));
				f.name = (name || '').replace(isin, '').trim() || f.name;
				const vals = cells.filter((c) => c !== "" && c !== name && c !== isin);
				[f.groesseMio, f.ter, f.ertrag, f.domizil, f.replikation] = [num(vals[0]), num(vals[1]), vals[2], vals[3], vals[4]];
			} else {
				const labels = heads.slice(heads.length - (named.length - 1));
				const vals = named.slice(1);
				labels.forEach((h, i) => {
					const v = vals[i] === "-" ? null : num(vals[i]);
					if (v === null) return;
					const key = h.replace(/\s?in %/, "").trim();
					if (kind === "jahre") f.jahre[key] = v; else f.rendite[key] = v;
				});
				if (!f.name) f.name = String(named[0] || '').replace(isin, '').trim();
			}
		}
	}
	const list = [...funds.values()].filter((f) => f.name);
	for (const f of list) { if (!Object.keys(f.rendite).length) delete f.rendite; if (!Object.keys(f.jahre).length) delete f.jahre; }
	return { title, funds: list, core: [...core], related: [...related].filter((i) => !core.has(i)) };
}

/** Holt alle Themen-Seiten (gedrosselt) und baut den Katalog. */
export async function buildCatalog({ delayMs = 2000, log = () => {} } = {}) {
	const out = { abgerufen: new Date().toISOString().slice(0, 10), quelle: "justETF-Themenseiten", themen: {}, fonds: {} };
	for (const [gruppe, slugs] of Object.entries(GUIDES)) {
		for (const slug of slugs) {
			try {
				const res = await fetch(guideUrl(slug), { headers: { "User-Agent": UA, "Accept-Language": "de-DE" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
				if (!res.ok) { log(`✗ ${slug}: ${res.status}`); continue; }
				const { title, funds, core, related } = parseGuide(await res.text());
				const coreSet = new Set(core.length ? core : funds.map((f) => f.isin));
				out.themen[slug] = { titel: title.replace(/^Die besten\s+/i, "").replace(/\s+\d{4}$/, ""), gruppe, link: guideUrl(slug), isins: [...coreSet], verwandt: related };
				for (const f of funds) {
					const prev = out.fonds[f.isin] || { themen: [] };
					const merged = { ...prev, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== null)) };
					merged.themen = coreSet.has(f.isin) ? [...new Set([...prev.themen, slug])] : prev.themen;
					out.fonds[f.isin] = merged;
				}
				log(`✓ ${gruppe} · ${slug}: ${coreSet.size} Fonds im Thema, ${related.length} verwandt`);
			} catch (e) { log(`! ${slug}: ${e.message}`); }
			await new Promise((r) => setTimeout(r, delayMs));
		}
	}
	return out;
}

/** Katalog laden: bevorzugt die aktuellere Datei (Volume vor Repo). */
export function loadCatalog(paths) {
	const ok = paths.filter((p) => p && existsSync(p)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
	return ok.length ? JSON.parse(readFileSync(ok[0], "utf8")) : { abgerufen: null, themen: {}, fonds: {} };
}
export function saveCatalog(path, cat) { writeFileSync(path, JSON.stringify(cat)); }
