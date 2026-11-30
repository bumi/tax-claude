// Einzelne ETFs bei Finanzfluss nachschlagen (öffentliche Informer-Seite, serverseitig gerendert; robots.txt erlaubt sie).
// Liefert u. a. Länder-, Branchen- und Regionenaufteilung, Risikokennzahlen, reale Renditen, Teilfreistellung,
// Eignung fürs Altersvorsorgedepot und Broker mit Sparplan. Einzelabrufe auf Anfrage, 24 h Zwischenspeicher, gedrosselt.
const UA = "Mozilla/5.0 (compatible; DeinGeld-Assistent/1.0)";
const TTL = 24 * 3600_000, MIN_GAP = 1500, PER_HOUR = Number(process.env.FINANZFLUSS_PER_HOUR || 60);
const cache = new Map();
let lastAt = 0, chain = Promise.resolve(), stamps = [];

// ETFs, ETCs und ETNs liegen unter /informer/etf/, aktiv gemanagte Fonds unter /informer/fonds/ (der ETF-Pfad leitet dorthin um)
export const pageUrl = (isin, type = "etf") => `https://www.finanzfluss.de/informer/${type === "fonds" ? "fonds" : "etf"}/${String(isin).toLowerCase()}/`;
export const fondswebUrl = (isin) => `https://www.fondsweb.com/de/${String(isin).toUpperCase()}`;

const REPL = { physical_full: "physisch (vollständig)", physical_sample: "physisch (optimiertes Sampling)", synthetic: "synthetisch (Swap)", swap: "synthetisch (Swap)" };
const r1 = (v) => (typeof v === "number" ? Math.round(v * 10) / 10 : undefined);
const top = (arr, nameKey, n = 6) => (arr || []).filter((x) => x && typeof x.weighting === "number").sort((a, b) => b.weighting - a.weighting).slice(0, n).map((x) => `${x[nameKey]} ${r1(x.weighting)} %`);

/** Liest den Nuxt-Payload (devalue-Format) und gibt den Produktdatensatz zurück. Exportiert für Tests. */
export function parsePage(html, isin) {
	const m = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
	if (!m) return null;
	const arr = JSON.parse(m[1]);
	const memo = new Map();
	const rev = (i, d = 0) => {
		if (typeof i !== "number" || i < 0 || d > 80) return i;
		if (memo.has(i)) return memo.get(i);
		const v = arr[i];
		let r;
		if (Array.isArray(v)) {
			if (typeof v[0] === "string" && ["Reactive", "ShallowReactive", "Ref", "ShallowRef", "EmptyRef"].includes(v[0])) r = v.length > 1 ? rev(v[1], d + 1) : null;
			else if (["Set", "Map", "Date"].includes(v[0])) r = v;
			else { r = []; memo.set(i, r); for (const x of v) r.push(rev(x, d + 1)); return r; }
		} else if (v && typeof v === "object") { r = {}; memo.set(i, r); for (const [k, x] of Object.entries(v)) r[k] = rev(x, d + 1); return r; }
		else r = v;
		memo.set(i, r);
		return r;
	};
	const root = rev(0);
	const o = root?.data?.[`informer-product-${isin}`];
	if (!o || !o.isin) return null;
	const k = o.latestRiskKpis || {}, nom = o.latestNominalTotalReturn || {}, real = o.latestRealTotalReturn || {};
	return {
		quelleName: "Finanzfluss",
		name: o.name, isin: o.isin, wkn: o.wkn, anbieter: o.issuer, index: o.baseIndex?.name,
		beschreibung: o.description,
		fondstyp: o.fundType, aktivGemanagt: o.fundType ? !/ETF|ETC|ETN|ETP/i.test(o.fundType) : undefined,
		ter: o.totalExpenseRatio != null ? `${String(o.totalExpenseRatio).replace(".", ",")} %` : undefined,
		ausgabeaufschlag: o.purchaseCharge != null ? `${String(o.purchaseCharge).replace(".", ",")} %` : undefined,
		ruecknahmegebuehr: o.redemptionFee ? `${String(o.redemptionFee).replace(".", ",")} %` : undefined,
		fondsmanagement: Array.isArray(o.fundManagement) ? o.fundManagement.map((m) => m?.name || m).filter(Boolean).join(", ") || undefined : (o.fundManagement?.name || o.fundManagement || undefined),
		anlageklassen: Array.isArray(o.assetClasses) ? o.assetClasses.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean) : undefined,
		fondsvolumen: o.fundVolume ? `${(o.fundVolume / 1e9).toLocaleString("de-DE", { maximumFractionDigits: 2 })} Mrd. € (${o.fundVolumeDate})` : undefined,
		anteilsklassenvolumen: o.shareClassVolume ? `${(o.shareClassVolume / 1e9).toLocaleString("de-DE", { maximumFractionDigits: 2 })} Mrd. €` : undefined,
		ertrag: o.isDistributing ? `ausschüttend (${o.distributionInterval})` : "thesaurierend",
		replikation: REPL[o.replicationMethod] || o.replicationMethod,
		auflage: o.releaseDate, positionen: o.positionsCount, top10Anteil: o.topTenPositionsPercentage != null ? `${r1(o.topTenPositionsPercentage)} %` : undefined,
		waehrungsgesichert: o.currencyHedged, wertpapierleihe: o.hasSecurityLending, ucits: o.isUcitsCompliant,
		teilfreistellung: o.partialExemption != null ? `${o.partialExemption} %` : undefined,
		altersvorsorgedepot: o.suitableForAvd, nachhaltig: o.isSustainableInvestmentOverall, risikoklasseSRI: o.summaryRiskIndicator,
		renditeProJahr: { nominal: { "1 J.": r1(nom.return1Year), "3 J.": r1(nom.return3Years), "5 J.": r1(nom.return5Years), "10 J.": r1(nom.return10Years), seitAuflage: r1(nom.returnSinceInception) }, real: { "1 J.": r1(real.return1Year), "3 J.": r1(real.return3Years), "5 J.": r1(real.return5Years), "10 J.": r1(real.return10Years), seitAuflage: r1(real.returnSinceInception) } },
		risiko: { stand: k.date, volatilitaet: { "1 J.": r1(k.volatilityOneYear), "3 J.": r1(k.volatilityThreeYears), "5 J.": r1(k.volatilityFiveYears), "10 J.": r1(k.volatilityTenYears) }, maxVerlust: { "1 J.": r1(k.drawdownOneYear), "3 J.": r1(k.drawdownThreeYears), "5 J.": r1(k.drawdownFiveYears), "10 J.": r1(k.drawdownTenYears) } },
		laender: top(o.countryDistributions, "iso2"), regionen: top(o.regionDistributions, "name"), branchen: top(o.industryDistributions, "industry"),
		sparplanBei: (o.brokerSavingsPlans || []).filter((b) => b.savingsPlan).map((b) => b.brokerName + (b.promotion ? " (Aktion)" : "")).slice(0, 12),
		aehnlicheFonds: (o.similarProducts || []).slice(0, 6).map((p) => ({ name: p.name, isin: p.isin, ter: p.totalExpenseRatio, ausschuettend: p.isDistributing })),
		links: { finanzfluss: pageUrl(isin, o.fundType && !/ETF|ETC|ETN|ETP/i.test(o.fundType) ? "fonds" : "etf"), fondsweb: fondswebUrl(isin) },
		// Rohwerte für Auswertungen (Depot-Röntgen): vollständige Verteilungen in %, Kosten als Zahl
		roh: {
			ter: o.totalExpenseRatio ?? null, ausgabeaufschlag: o.purchaseCharge ?? null, top10: o.topTenPositionsPercentage ?? null, positionen: o.positionsCount ?? null,
			ausschuettend: !!o.isDistributing, synthetisch: /swap|synthetic/i.test(o.replicationMethod || ""), index: o.baseIndex?.name || null, fondstyp: o.fundType || null,
			laender: Object.fromEntries((o.countryDistributions || []).filter((x) => x && typeof x.weighting === "number").map((x) => [x.iso2, x.weighting])),
			regionen: Object.fromEntries((o.regionDistributions || []).filter((x) => x && typeof x.weighting === "number").map((x) => [x.name, x.weighting])),
			branchen: Object.fromEntries((o.industryDistributions || []).filter((x) => x && typeof x.weighting === "number").map((x) => [x.industry, x.weighting])),
			anlageklassen: Object.fromEntries((o.assetAllocations || []).filter((x) => x && typeof x.weighting === "number").map((x) => [x.assetType || x.name, x.weighting])),
		},
		abgerufen: new Date().toISOString().slice(0, 10),
	};
}

export function lookup(isin) {
	isin = String(isin || "").trim().toUpperCase();
	if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return Promise.reject(new Error("Keine gültige ISIN"));
	const hit = cache.get(isin);
	if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.value);
	const job = chain.then(async () => {
		stamps = stamps.filter((t) => Date.now() - t < 3600_000);
		if (stamps.length >= PER_HOUR) throw new Error("Zu viele Abfragen bei Finanzfluss in kurzer Zeit.");
		const wait = lastAt + MIN_GAP - Date.now();
		if (wait > 0) await new Promise((r) => setTimeout(r, wait));
		lastAt = Date.now(); stamps.push(lastAt);
		const res = await fetch(pageUrl(isin), { headers: { "User-Agent": UA, "Accept-Language": "de-DE" }, signal: AbortSignal.timeout(15_000) });
		if (!res.ok) throw new Error(`Finanzfluss antwortet mit ${res.status}`);
		const value = parsePage(await res.text(), isin) || { isin, gefunden: false, links: { finanzfluss: pageUrl(isin), fondsweb: fondswebUrl(isin) } };
		cache.set(isin, { at: Date.now(), value });
		if (cache.size > 500) cache.delete(cache.keys().next().value);
		return value;
	});
	chain = job.catch(() => {});
	return job;
}
