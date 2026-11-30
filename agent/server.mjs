// Server für „Dein Geld“: liefert die statischen Seiten aus und betreibt den Assistenten.
// Ein Prozess besitzt die pi-durable-Datenbank (SQLite auf dem Fly-Volume). Jede Besucherin und jeder Besucher bekommt
// anonym ein eigenes Gespräch (Cookie), das Neustarts und Abstürze übersteht.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, Harness, LiveDoc } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { DeinGeld, KB, UI_TOOLS, setCatalog, catalogInfo, searchFunds, catalogMap } from "./lib/extension.mjs";
import * as roentgen from "./lib/roentgen.mjs";
import { buildCatalog, saveCatalog } from "./lib/katalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8080);
const DATA = process.env.DATA_DIR || path.join(ROOT, "agent", ".data");
const PROVIDER = process.env.AGENT_PROVIDER || "openrouter";
const MODEL = process.env.AGENT_MODEL || "anthropic/claude-sonnet-5.5";
const PROD = process.env.NODE_ENV === "production";
const LIMITS = {
	perSessionPerHour: Number(process.env.LIMIT_SESSION_HOUR || 30),
	perIpPerHour: Number(process.env.LIMIT_IP_HOUR || 60),
	globalPerDay: Number(process.env.LIMIT_GLOBAL_DAY || 3000),
	messageChars: 2000,
	stateChars: 12000,
	retentionDays: Number(process.env.RETENTION_DAYS || 30),
};
const context = BACKGROUND_CONTEXT;
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ── Modelle ──────────────────────────────────────────────────────────────────
async function setupModels() {
	const models = createModels();
	if (PROVIDER === "faux") {
		// Für lokale Tests ohne API-Schlüssel: antwortet mit einer festen Nachricht
		const { fauxProvider, fauxAssistantMessage, fauxText, fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
		const faux = fauxProvider({ provider: "faux", models: [{ id: "faux" }] });
		models.setProvider(faux.provider);
		// Testablauf: Werkzeuge aufrufen, dann antworten. "einstellen" im Text löst zusätzlich seite_einstellen aus.
		let n = 0;
		const reply = (ctx) => {
			const msgs = ctx.messages, last = msgs[msgs.length - 1];
			if (last?.role === "toolResult") {
				const results = msgs.filter((m) => m.role === "toolResult").slice(-3).map((m) => textOf(m.content).slice(0, 80));
				return fauxAssistantMessage(`Testantwort: Netto etwa 2.782 € im Monat. ${results.join(" | ")}`);
			}
			const text = typeof last?.content === "string" ? last.content : textOf(last?.content);
			if (text.startsWith("[Quellenprüfung]")) return fauxAssistantMessage("**Quellen und Prüfung:** Netto: eigene Rechnung mit dem Lohnrechner der Website.");
			const calls = [fauxToolCall("lohn_berechnen", { brutto_monat: 4330 }, { id: "c" + ++n }), fauxToolCall("karte_zeigen", { titel: "Test", zeilen: [{ name: "Netto", wert: "2.782 €" }] }, { id: "c" + ++n })];
			if (/einstellen/i.test(text.split("\n")[0])) calls.push(fauxToolCall("seite_einstellen", { einstellungen: { rate: 500 }, grund: "Sparrate auf 500 €" }, { id: "c" + ++n }));
			return fauxAssistantMessage([fauxText("Ich rechne kurz nach."), ...calls], { stopReason: "toolUse" });
		};
		faux.setResponses(Array.from({ length: 1000 }, () => reply));
		globalThis.__faux = faux;
		return { models, model: { provider: "faux", modelId: "faux" } };
	}
	const { openrouterProvider } = await import("@earendil-works/pi-ai/providers/openrouter");
	models.setProvider(openrouterProvider()); // liest OPENROUTER_API_KEY
	return { models, model: { provider: "openrouter", modelId: MODEL } };
}

// ── Sitzungen: Cookie → Gespräch ────────────────────────────────────────────
mkdirSync(DATA, { recursive: true });
const appDb = new DatabaseSync(path.join(DATA, "app.sqlite"));
appDb.exec(`CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, conversation TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, messages INTEGER NOT NULL)`);
const qGet = appDb.prepare("SELECT conversation FROM sessions WHERE sid = ? AND seen > ?");
const qPut = appDb.prepare("INSERT OR REPLACE INTO sessions (sid, conversation, created, seen) VALUES (?, ?, ?, ?)");
const qSeen = appDb.prepare("UPDATE sessions SET seen = ? WHERE sid = ?");
const qDelOld = appDb.prepare("DELETE FROM sessions WHERE seen < ?");
const qDay = appDb.prepare("SELECT messages FROM usage WHERE day = ?");
const qDayInc = appDb.prepare("INSERT INTO usage (day, messages) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET messages = messages + 1");

function cookieSid(req) {
	const m = (req.headers.cookie || "").match(/(?:^|;\s*)dg_sid=([A-Za-z0-9_-]{20,64})/);
	return m ? m[1] : null;
}
function setCookie(res, sid) {
	res.setHeader("Set-Cookie", `dg_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LIMITS.retentionDays * 86400}${PROD ? "; Secure" : ""}`);
}

// ── Rate-Limit (im Speicher, pro Stunde) ─────────────────────────────────────
const buckets = new Map();
function allow(key, max) {
	const now = Date.now(), b = buckets.get(key) || [];
	const recent = b.filter((t) => now - t < 3600_000);
	if (recent.length >= max) { buckets.set(key, recent); return false; }
	recent.push(now); buckets.set(key, recent); return true;
}

// ── Gesprächsansicht für den Browser ─────────────────────────────────────────
function textOf(content) {
	if (typeof content === "string") return content;
	return (content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
}
function toClient(view) {
	const items = [];
	for (const e of view.entries || []) {
		if (e.kind === "app.user") items.push({ id: e.id, role: e.data?.auto ? "auto" : "user", text: e.data?.text || "" });
		else if (e.kind === "pi.assistant") {
			const msg = e.model?.[0];
			if (!msg) continue;
			const blocks = Array.isArray(msg.content) ? msg.content : [];
			const actions = blocks.filter((b) => b.type === "toolCall" && UI_TOOLS.includes(b.name)).map((b) => ({ id: b.id, tool: b.name, args: b.arguments }));
			const work = blocks.filter((b) => b.type === "toolCall" && !UI_TOOLS.includes(b.name)).map((b) => b.name);
			const text = textOf(blocks);
			if (text || actions.length || work.length) items.push({ id: e.id, role: "assistant", text, actions, work, aborted: msg.stopReason === "aborted" || undefined });
		}
	}
	const live = view.docs?.[LiveDoc.kind] ?? view.docs?.["pi.live"];
	const partial = live?.generation?.message ? textOf(live.generation.message.content) : "";
	const running = (live?.tools || []).map((t) => t.name || t.call?.name).filter(Boolean);
	const failure = live?.runFailure ? { reason: live.runFailure.reason } : undefined;
	return { busy: !!live?.run, items, partial, running, failure };
}

// ── Harness ─────────────────────────────────────────────────────────────────
const { models, model } = await setupModels();
const registry = createRegistry();
registry.install(DeinGeld);
const harness = await Harness.open(await openNodeSqliteStorage(path.join(DATA, "agent.sqlite")), {
	models,
	registry,
	identity: { attribution: { name: "Dein Geld", url: process.env.PUBLIC_URL || "https://dein-geld.fly.dev" } },
	settings: { retry: { maxRetries: 2 }, afterFailedRun: "continue", toolExecution: "parallel" },
	onReport: (r) => log("report", r.kind, r.reason || "", r.error?.message || ""),
}, context);
harness.resume();
harness.closed.then((end) => { log("harness closed", end.kind); process.exit(end.kind === "failed" ? 1 : 0); });

async function conversationFor(sid) {
	const now = Date.now();
	const row = qGet.get(sid, now - LIMITS.retentionDays * 86400_000);
	if (row) {
		qSeen.run(now, sid);
		const c = await harness.conversation(row.conversation, context);
		if (c) return c;
	}
	const conv = await harness.createConversation({ ownership: { kind: "ownerless" }, agent: { model, maxTurns: 8 } }, context);
	qPut.run(sid, conv.id, now, now);
	return conv;
}

// ── HTTP ────────────────────────────────────────────────────────────────────
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".json": "application/json" };
const STATIC = /^\/(?:[a-z0-9-]+\.(?:html|css|js|png|svg|ico)|old\/[a-z0-9-]+\.(?:html|png))$/;
const SECURITY = {
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"X-Frame-Options": "SAMEORIGIN",
};

function send(res, code, body, headers = {}) {
	res.writeHead(code, { ...SECURITY, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
	res.end(typeof body === "string" ? body : JSON.stringify(body));
}
async function readJson(req, max = 32_000) {
	let size = 0; const chunks = [];
	for await (const c of req) { size += c.length; if (size > max) throw Object.assign(new Error("zu groß"), { code: 413 }); chunks.push(c); }
	return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}
const clientIp = (req) => String(req.headers["fly-client-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

async function handleChat(req, res) {
	let sid = cookieSid(req);
	if (!sid) { sid = randomBytes(24).toString("base64url"); setCookie(res, sid); }
	const body = await readJson(req);
	const text = String(body.message || "").trim().slice(0, LIMITS.messageChars);
	if (!text) return send(res, 400, { error: "Leere Nachricht" });
	const day = new Date().toISOString().slice(0, 10);
	if ((qDay.get(day)?.messages || 0) >= LIMITS.globalPerDay) return send(res, 429, { error: "Der Assistent hat für heute sein Kontingent erreicht. Bitte versuch es morgen wieder." });
	if (!allow("s:" + sid, LIMITS.perSessionPerHour) || !allow("i:" + clientIp(req), LIMITS.perIpPerHour)) return send(res, 429, { error: "Zu viele Nachrichten in kurzer Zeit. Bitte warte ein paar Minuten." });
	const page = String(body.page || "").replace(/[^a-z0-9.-]/g, "").slice(0, 40);
	const state = JSON.stringify(body.state || {}).slice(0, LIMITS.stateChars);
	const summary = String(body.summary || "").slice(0, LIMITS.stateChars);
	const profile = String(body.profile || "").slice(0, 6000);
	const content = `${text}\n\n<seite name="${page}">\nEinstellungen (aus dem Link): ${state}\nSichtbare Ergebnisse:\n${summary}\n</seite>` + (profile ? `\n\n<vermoegen>\n${profile}\n</vermoegen>` : "");
	const conv = await conversationFor(sid);
	qDayInc.run(day);
	const requestId = typeof body.requestId === "string" && /^[\w-]{8,64}$/.test(body.requestId) ? body.requestId : randomUUID();
	await conv.submit({ type: "input", content, requestId, entry: { kind: "app.user", data: { text, page, auto: !!body.auto } } }, context);
	send(res, 202, { ok: true });
}

async function handleStream(req, res) {
	const sid = cookieSid(req);
	res.writeHead(200, { ...SECURITY, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
	if (!sid) { res.write(`data: ${JSON.stringify({ busy: false, items: [], partial: "" })}\n\n`); return res.end(); }
	const conv = await conversationFor(sid);
	const watch = await conv.watch(context, { min: 20, max: 60 });
	let last = "", timer = null, closed = false;
	const push = (value) => {
		if (closed) return;
		const out = JSON.stringify(toClient(value));
		if (out !== last) { last = out; res.write(`data: ${out}\n\n`); }
	};
	let pending = watch.value;
	push(pending);
	watch.start(async (call) => {
		if (call.kind !== "value") return;
		pending = call.value;
		if (!timer) timer = setTimeout(() => { timer = null; push(pending); }, 80);
	});
	const ping = setInterval(() => { if (!closed) res.write(": ping\n\n"); }, 20_000);
	req.on("close", async () => { closed = true; clearInterval(ping); clearTimeout(timer); await watch.stop().catch(() => {}); });
}

async function handleAbort(req, res) {
	const sid = cookieSid(req);
	if (!sid) return send(res, 200, { ok: true });
	const conv = await conversationFor(sid);
	await conv.abort(context).catch(() => {});
	send(res, 200, { ok: true });
}

async function handleReset(req, res) {
	// Neues Gespräch: die Sitzung bekommt ein neues, leeres Gespräch
	const sid = cookieSid(req);
	if (sid) { const conv = await harness.createConversation({ ownership: { kind: "ownerless" }, agent: { model, maxTurns: 8 } }, context); qPut.run(sid, conv.id, Date.now(), Date.now()); }
	send(res, 200, { ok: true });
}

async function serveStatic(req, res, url) {
	let p = url.pathname === "/" ? "/index.html" : url.pathname;
	if (!STATIC.test(p)) return send(res, 404, { error: "Nicht gefunden" });
	const file = path.join(ROOT, p);
	try {
		const st = await stat(file);
		res.writeHead(200, { ...SECURITY, "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": p.endsWith(".html") ? "no-cache" : "public, max-age=3600" });
		res.end(await readFile(file));
	} catch { send(res, 404, { error: "Nicht gefunden" }); }
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url, "http://x");
	try {
		if (url.pathname === "/healthz") return send(res, 200, { ok: true, wissen: KB.count, etf: catalogInfo() });
		if (url.pathname.startsWith("/api/")) {
			if (req.method === "POST" && url.pathname === "/api/chat") return await handleChat(req, res);
			if (req.method === "GET" && url.pathname === "/api/stream") return await handleStream(req, res);
			if (req.method === "POST" && url.pathname === "/api/abort") return await handleAbort(req, res);
			if (req.method === "POST" && url.pathname === "/api/reset") return await handleReset(req, res);
			if (req.method === "GET" && url.pathname === "/api/fonds-suche") return send(res, 200, { treffer: searchFunds(String(url.searchParams.get("q") || "").slice(0, 80)) });
			if (req.method === "POST" && url.pathname === "/api/roentgen") {
				if (!allow("r:" + clientIp(req), 20)) return send(res, 429, { error: "Zu viele Auswertungen in kurzer Zeit. Bitte später erneut versuchen." });
				const body = await readJson(req, 8000);
				const pos = (Array.isArray(body.positionen) ? body.positionen : []).slice(0, 25).map((p) => ({ isin: String(p.isin || "").toUpperCase().trim(), wert: Math.max(0, Math.min(1e8, Number(p.wert) || 0)) })).filter((p) => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(p.isin) && p.wert > 0);
				return send(res, 200, await roentgen.analyze(pos, { catalog: catalogMap() }));
			}
			return send(res, 404, { error: "Unbekannt" });
		}
		if (req.method === "GET" || req.method === "HEAD") return await serveStatic(req, res, url);
		send(res, 405, { error: "Nicht erlaubt" });
	} catch (e) {
		log("error", url.pathname, e.message);
		if (!res.headersSent) send(res, e.code === 413 ? 413 : 500, { error: e.code === 413 ? "Anfrage zu groß" : "Interner Fehler" });
		else res.end();
	}
});

// ETF-Katalog wöchentlich aus den justETF-Themenseiten erneuern (ein Abruf je Thema, gedrosselt)
async function refreshCatalog() {
	const info = catalogInfo();
	if (info.abgerufen && Date.now() - Date.parse(info.abgerufen) < 6.5 * 86400_000) return;
	log("ETF-Katalog wird erneuert …");
	const cat = await buildCatalog({ delayMs: 4000 });
	if (Object.keys(cat.fonds).length > 500) { saveCatalog(path.join(DATA, "etf-katalog.json"), cat); setCatalog(cat); log("ETF-Katalog erneuert", catalogInfo()); }
	else log("ETF-Katalog: zu wenige Fonds, alter Stand bleibt");
}
if (process.env.CATALOG_REFRESH !== "off") { setTimeout(() => refreshCatalog().catch((e) => log("Katalog-Fehler", e.message)), 60_000).unref(); setInterval(() => refreshCatalog().catch((e) => log("Katalog-Fehler", e.message)), 24 * 3600_000).unref(); }

// Alte Sitzungen aufräumen (Zuordnung Cookie → Gespräch)
setInterval(() => qDelOld.run(Date.now() - LIMITS.retentionDays * 86400_000), 6 * 3600_000).unref();

server.listen(PORT, "0.0.0.0", () => log(`Dein Geld läuft auf :${PORT} (Modell ${model.provider}/${model.modelId}, Wissen ${KB.count} Abschnitte)`));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, async () => { log("beende…"); server.close(); await harness.close(context).catch(() => {}); process.exit(0); });
