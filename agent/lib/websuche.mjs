// Websuche über OpenRouter (web-Plugin, Exa): liefert eine kurze, belegte Zusammenfassung und die Quellen-URLs.
// Wird nur genutzt, wenn die Wissensbasis und die Fondsdaten nicht reichen (z. B. aktuelle Gesetzesänderungen, Zinsen).
const URL_API = "https://openrouter.ai/api/v1/chat/completions";
const MODEL = process.env.WEB_SEARCH_MODEL || "anthropic/claude-haiku-5.5";
const PER_HOUR = Number(process.env.WEB_PER_HOUR || 120), TTL = 6 * 3600_000;
const cache = new Map();
let stamps = [];

export async function search(frage, { domains } = {}) {
	const key = JSON.stringify([frage.trim().toLowerCase(), domains || null]);
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < TTL) return hit.value;
	if (process.env.AGENT_PROVIDER === "faux") return { antwort: "Testmodus: keine Websuche.", quellen: [] };
	const apiKey = process.env.OPENROUTER_API_KEY;
	if (!apiKey) throw new Error("Websuche nicht verfügbar (kein OPENROUTER_API_KEY).");
	stamps = stamps.filter((t) => Date.now() - t < 3600_000);
	if (stamps.length >= PER_HOUR) throw new Error("Websuche vorübergehend ausgelastet. Bitte später erneut versuchen.");
	stamps.push(Date.now());
	const plugin = { id: "web", engine: "exa", max_results: 6 };
	if (domains?.length) plugin.include_domains = domains.slice(0, 10);
	const res = await fetch(URL_API, {
		method: "POST",
		headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "Dein Geld" },
		body: JSON.stringify({
			model: MODEL,
			max_tokens: 900,
			plugins: [plugin],
			messages: [
				{ role: "system", content: "Du recherchierst Fakten für einen deutschen Finanz-Assistenten. Antworte auf Deutsch, knapp und sachlich, ausschließlich mit Informationen aus den Suchergebnissen. Nenne zu jeder Zahl die Quelle (Name und Datum, wenn erkennbar). Bevorzuge Primärquellen (Gesetze, Behörden, Statistikämter, Emittenten). Wenn die Ergebnisse die Frage nicht klar beantworten oder sich widersprechen, sag das ausdrücklich. Erfinde nichts." },
				{ role: "user", content: frage },
			],
		}),
		signal: AbortSignal.timeout(45_000),
	});
	if (!res.ok) throw new Error(`Websuche fehlgeschlagen (${res.status})`);
	const j = await res.json();
	const msg = j.choices?.[0]?.message || {};
	const quellen = [];
	const seen = new Set();
	for (const a of msg.annotations || []) {
		const c = a.url_citation || a;
		if (!c?.url || seen.has(c.url)) continue;
		seen.add(c.url);
		quellen.push({ titel: c.title || c.url, url: c.url, auszug: c.content ? String(c.content).slice(0, 400) : undefined });
	}
	const value = { antwort: typeof msg.content === "string" ? msg.content : "", quellen, hinweis: quellen.length ? "Nur Aussagen mit Quelle übernehmen und die Quelle verlinken." : "Keine Quellen gefunden: Ergebnis nicht verwenden oder als nicht geprüft kennzeichnen.", abgerufen: new Date().toISOString().slice(0, 10) };
	cache.set(key, { at: Date.now(), value });
	if (cache.size > 300) cache.delete(cache.keys().next().value);
	return value;
}
