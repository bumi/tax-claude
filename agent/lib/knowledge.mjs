// Wissensbasis: Markdown-Dateien in agent/knowledge, nach Überschriften in Abschnitte zerlegt,
// mit einfacher Stichwortsuche (BM25). Klein genug, um ohne Vektordatenbank auszukommen.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "knowledge");

const STOP = new Set("der die das und oder ein eine einer eines einem den dem des in im ist sind auf für mit von zu zum zur bei als wie was wer wo wie viel viele nicht auch an aus es sie er wir ich du man noch nur über unter so dass da hat haben wird werden kann the of and to a".split(" "));
const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
const tokens = (s) => norm(s).split(/[^a-z0-9%€.,]+/).map((t) => t.replace(/[.,]+$/, "")).filter((t) => t.length > 1 && !STOP.has(t));

export function loadKnowledge() {
	const chunks = [];
	for (const file of readdirSync(DIR).filter((f) => f.endsWith(".md")).sort()) {
		const text = readFileSync(path.join(DIR, file), "utf8");
		let heading = [], buf = [];
		const flush = () => {
			const body = buf.join("\n").trim();
			if (body.length > 20) chunks.push({ file, title: heading.filter(Boolean).join(" › "), text: body });
			buf = [];
		};
		for (const line of text.split("\n")) {
			const m = line.match(/^(#{1,4})\s+(.*)/);
			if (m) { flush(); heading = heading.slice(0, m[1].length - 1); heading[m[1].length - 1] = m[2].trim(); }
			else buf.push(line);
		}
		flush();
	}
	// große Abschnitte teilen, damit Treffer handlich bleiben
	const out = [];
	for (const c of chunks) {
		if (c.text.length <= 2500) { out.push(c); continue; }
		const parts = c.text.split(/\n(?=\|)|\n\n/);
		let cur = "";
		for (const p of parts) { if ((cur + p).length > 2500 && cur) { out.push({ ...c, text: cur }); cur = ""; } cur += (cur ? "\n\n" : "") + p; }
		if (cur) out.push({ ...c, text: cur });
	}
	const docs = out.map((c, id) => ({ id, ...c, toks: tokens(c.title + " " + c.title + " " + c.text) }));
	const df = new Map();
	for (const d of docs) for (const t of new Set(d.toks)) df.set(t, (df.get(t) || 0) + 1);
	const avg = docs.reduce((a, d) => a + d.toks.length, 0) / Math.max(1, docs.length);
	return {
		count: docs.length,
		files: [...new Set(docs.map((d) => d.file))],
		search(query, limit = 5) {
			const q = tokens(query);
			const scored = docs.map((d) => {
				let s = 0;
				const tf = new Map();
				for (const t of d.toks) tf.set(t, (tf.get(t) || 0) + 1);
				for (const t of q) {
					// auch Wortanfänge zählen (z. B. "rente" findet "rentenversicherung")
					let f = tf.get(t) || 0;
					if (!f && t.length >= 4) for (const [k, v] of tf) if (k.startsWith(t)) f += v * 0.5;
					if (!f) continue;
					const idf = Math.log(1 + (docs.length - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
					s += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.toks.length / avg))));
				}
				return { d, s };
			}).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit);
			return scored.map(({ d, s }) => ({ quelle: d.file, abschnitt: d.title, relevanz: Math.round(s * 10) / 10, text: d.text }));
		},
		read(file, section) {
			const hits = docs.filter((d) => d.file === file && (!section || norm(d.title).includes(norm(section))));
			return hits.slice(0, 6).map((d) => ({ abschnitt: d.title, text: d.text }));
		},
	};
}
