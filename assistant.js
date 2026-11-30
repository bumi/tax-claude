// Assistent für „Dein Geld“: Chat-Seitenleiste auf jeder Seite.
// Schickt Frage + Einstellungen (aus dem Link) + sichtbare Ergebnisse an /api/chat, empfängt das Gespräch über
// /api/stream und führt Oberflächen-Aktionen des Assistenten sichtbar aus (Einstellungen setzen, Abschnitt zeigen,
// Diagramme und Übersichten im Chat).
(function () {
  'use strict';
  if (window.__dgAssistant) return;
  window.__dgAssistant = true;

  const PAGE = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
  const SUGGEST = {
    index: ['Wo fange ich am besten an?', 'Wie viel sollte ich fürs Alter sparen?', 'Was ist ein ETF, einfach erklärt?'],
    steuern: ['Erklär mir meine Abrechnung', 'Wohin fließt meine Lohnsteuer?', 'Was bringt mir eine Gehaltserhöhung um 300 €?'],
    vermoegen: ['Reicht meine Sparrate?', 'Was passiert bei einem Crash kurz vor der Rente?', 'Welche ETFs empfiehlst du mir?'],
    portfolio: ['Welcher Mix passt zu mir?', 'Warum Anleihen beimischen?', 'Welche ETFs empfiehlst du für diese Aufteilung?'],
    kosten: ['Was lohnt sich für mich am meisten?', 'Was ist das Altersvorsorgedepot?', 'Lohnt sich die Betriebsrente?'],
    'mein-vermoegen': ['Was fällt dir an meinem Depot auf?', 'Wie sieht ein sinnvoller nächster Schritt aus?', 'Ist mein Notgroschen groß genug?', 'Welche Anlageklassen fehlen mir?'],
    gedanken: ['Ist die gesetzliche Rente ein schlechtes Geschäft?', 'Erklär mir die Bodenwertsteuer', 'Was spricht gegen eine reine Konsumsteuer?'],
  };
  const TOOL_LABEL = { wissen_suchen: 'sucht in den geprüften Daten', wissen_lesen: 'liest Quellen', lohn_berechnen: 'rechnet die Lohnabrechnung', sparplan_rechnen: 'rechnet den Sparplan', sparrate_finden: 'sucht die passende Sparrate', historische_renditen: 'prüft historische Renditen', crashs_auflisten: 'schaut sich Crashs an', etf_beispiele: 'sucht passende ETFs', etf_themen: 'schaut in den ETF-Katalog', etf_suchen: 'durchsucht den ETF-Katalog', fonds_nachschlagen: 'schlägt den Fonds bei justETF und Finanzfluss nach', fonds_links: 'sucht Links', aktive_fonds: 'sucht aktive Fonds', depot_roentgen: 'röntgt das Depot', web_suche: 'prüft Quellen im Web', seite_einstellen: 'stellt die Seite ein', abschnitt_zeigen: 'zeigt einen Abschnitt', diagramm_zeigen: 'zeichnet ein Diagramm', karte_zeigen: 'erstellt eine Übersicht' };

  const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* egal */ } }, del: (k) => { try { sessionStorage.removeItem(k); } catch (e) { /* egal */ } } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v) => typeof v === 'number' ? v.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : esc(v);

  // Kleines, sicheres Markdown: Absätze, Listen, **fett**, *kursiv*, `code`, [Link](https://…)
  function md(text) {
    const inline = (s) => esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|[a-z]+\.html[^)\s]*)\)/g, (m, t, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);
    const out = []; let list = null;
    for (const raw of String(text).split('\n')) {
      const line = raw.trimEnd();
      const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
      if (li) { const tag = /^\s*\d/.test(line) ? 'ol' : 'ul'; if (!list || list.tag !== tag) { if (list) out.push(`</${list.tag}>`); list = { tag }; out.push(`<${tag}>`); } out.push(`<li>${inline(li[1])}</li>`); continue; }
      if (list) { out.push(`</${list.tag}>`); list = null; }
      if (!line.trim()) continue;
      const h = line.match(/^#{1,4}\s+(.*)/);
      out.push(h ? `<p><strong>${inline(h[1])}</strong></p>` : `<p>${inline(line)}</p>`);
    }
    if (list) out.push(`</${list.tag}>`);
    return out.join('');
  }

  // Zu jeder genannten ISIN Links zu justETF und Finanzfluss ergänzen, falls die Antwort sie nicht schon enthält
  const ISIN_RE = /\b([A-Z]{2}[A-Z0-9]{9}[0-9])\b/g;
  function linkIsins(html) {
    const done = new Set();
    return html.split(/(<a\b[^>]*>[\s\S]*?<\/a>)/).map((part) => {
      if (part.startsWith('<a')) return part;
      return part.replace(ISIN_RE, (isin) => {
        const has = html.includes('isin=' + isin) && html.toLowerCase().includes('/informer/etf/' + isin.toLowerCase());
        if (has || done.has(isin)) return isin;
        done.add(isin);
        return `${isin} <span class="dg-links">(<a href="https://www.justetf.com/de/etf-profile.html?isin=${isin}" target="_blank" rel="noopener">justETF</a> · <a href="https://www.finanzfluss.de/informer/etf/${isin.toLowerCase()}/" target="_blank" rel="noopener">Finanzfluss</a>)</span>`;
      });
    }).join('');
  }

  // ── Diagramme und Übersichten im Chat ──
  const COLORS = ['#1F5C4A', '#B4432F', '#4F6F86', '#8A5D12', '#7D6E8C', '#5E9C7C'];
  function chart(a) {
    const series = (a.reihen || []).filter((r) => Array.isArray(r.werte) && r.werte.length).slice(0, 6);
    if (!series.length) return '';
    const xs = [...new Set(series.flatMap((r) => r.werte.map((p) => String(p.x))))];
    const ys = series.flatMap((r) => r.werte.map((p) => Number(p.y))).filter(isFinite);
    let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys); if (hi === lo) hi = lo + 1;
    const W = 360, H = 200, L = 46, R = 8, T = 10, B = 34;
    const X = (i) => L + (xs.length === 1 ? (W - L - R) / 2 : (i / (xs.length - 1)) * (W - L - R));
    const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const unit = a.einheit ? ' ' + esc(a.einheit) : '';
    const short = (v) => Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio' : Math.abs(v) >= 1e4 ? Math.round(v / 1e3).toLocaleString('de-DE') + ' T' : v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    let g = '';
    for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4; g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#EEEBE4"/><text x="${L - 5}" y="${Y(v) + 3}" font-size="9" fill="#5D6470" text-anchor="end">${short(v)}</text>`; }
    const step = Math.ceil(xs.length / 7);
    xs.forEach((x, i) => { if (i % step === 0 || i === xs.length - 1) g += `<text x="${X(i)}" y="${H - 18}" font-size="9" fill="#5D6470" text-anchor="middle">${esc(x).slice(0, 10)}</text>`; });
    if (a.art === 'balken') {
      const bw = Math.max(2, ((W - L - R) / xs.length) / (series.length + 0.6));
      series.forEach((r, si) => r.werte.forEach((p) => { const i = xs.indexOf(String(p.x)), v = Number(p.y); const x = X(i) - (bw * series.length) / 2 + si * bw; g += `<rect x="${x}" y="${Math.min(Y(v), Y(0))}" width="${bw - 1}" height="${Math.abs(Y(v) - Y(0))}" fill="${COLORS[si]}"><title>${esc(r.name)}: ${fmt(v)}${unit}</title></rect>`; }));
    } else {
      series.forEach((r, si) => { const pts = r.werte.map((p) => [xs.indexOf(String(p.x)), Number(p.y)]).filter((p) => isFinite(p[1])); g += `<path d="${pts.map((p, k) => (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('')}" fill="none" stroke="${COLORS[si]}" stroke-width="2"/>`; });
    }
    const legend = series.length > 1 || a.einheit ? `<div class="dg-legend">${series.map((r, si) => `<span style="--c:${COLORS[si]}">${esc(r.name)}</span>`).join('')}${a.einheit ? `<span style="--c:transparent">in ${esc(a.einheit)}</span>` : ''}</div>` : '';
    return `<div class="dg-card"><h4>${esc(a.titel || '')}</h4><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(a.titel || 'Diagramm')}">${g}</svg>${legend}${a.hinweis ? `<div class="dg-note">${esc(a.hinweis)}</div>` : ''}</div>`;
  }
  const card = (a) => `<div class="dg-card"><h4>${esc(a.titel || '')}</h4><table>${(a.zeilen || []).map((z) => `<tr><td>${esc(z.name)}</td><td>${esc(z.wert)}</td></tr>`).join('')}</table>${a.hinweis ? `<div class="dg-note">${esc(a.hinweis)}</div>` : ''}</div>`;

  // ── Zustand der Seite ──
  function pageState() {
    const q = {};
    new URLSearchParams(location.search).forEach((v, k) => { q[k] = v; });
    return q;
  }
  function pageSummary() {
    const main = document.querySelector('main') || document.body;
    const clone = main.cloneNode(true);
    clone.querySelectorAll('script, style, svg, .sources, nav, .dg-panel').forEach((n) => n.remove());
    return (clone.innerText || clone.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 9000);
  }

  // Grobe Vermögensangaben aus „Mein Vermögen“ (nur im Browser gespeichert)
  function profileText() { try { return localStorage.getItem('deingeld.vermoegen.v1.text') || ''; } catch (e) { return ''; } }

  // ── Oberfläche ──
  const fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'dg-fab'; fab.setAttribute('aria-label', 'Assistent öffnen');
  fab.innerHTML = '<span aria-hidden="true">💬</span> Fragen';
  const panel = document.createElement('aside');
  panel.className = 'dg-panel'; panel.hidden = true; panel.setAttribute('aria-label', 'Assistent');
  panel.innerHTML = `<div class="dg-head"><h2>Dein Assistent</h2><button type="button" data-new title="Neues Gespräch">Neu</button><button type="button" class="dg-x" data-close aria-label="Schließen">×</button></div>
    <div class="dg-log" aria-live="polite"></div>
    <div class="dg-chips"></div>
    <form class="dg-form"><textarea rows="1" placeholder="Frag mich zu deiner Rechnung …" aria-label="Deine Frage" maxlength="2000"></textarea><button type="submit">Senden</button></form>
    <div class="dg-foot">KI-Assistent: kann Fehler machen. Prüf vor einem Kauf Kosten und Basisinformationsblatt. Er sieht die Einstellungen und Ergebnisse dieser Seite. Gespräche werden anonym gespeichert und nach 30 Tagen gelöscht.</div>`;
  document.body.append(fab, panel);
  const log = panel.querySelector('.dg-log'), chips = panel.querySelector('.dg-chips'), form = panel.querySelector('form'), ta = panel.querySelector('textarea'), btn = form.querySelector('button');

  let es = null, view = { busy: false, items: [], partial: '' }, seen = null, offline = false, err = '';

  function render() {
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    let h = '';
    if (!view.items.length && !view.busy) h += `<div class="dg-msg dg-bot"><p>Hallo! Ich kenne die Rechnungen dieser Seite und die geprüften Daten dahinter. Frag mich etwas, oder bitte mich, etwas einzustellen oder zu vergleichen.</p></div>`;
    for (const it of view.items) {
      if (it.role === 'user') h += `<div class="dg-msg dg-user">${esc(it.text)}</div>`;
      else if (it.role === 'auto') h += `<div class="dg-auto">Seite aktualisiert</div>`;
      else {
        let inner = it.text ? md(it.text) : '';
        for (const a of it.actions || []) {
          if (a.tool === 'diagramm_zeigen') inner += chart(a.args || {});
          else if (a.tool === 'karte_zeigen') inner += card(a.args || {});
          else if (a.tool === 'seite_einstellen') inner += `<div class="dg-action">⚙︎ ${esc((a.args && a.args.grund) || 'Einstellungen geändert')}</div>`;
          else if (a.tool === 'abschnitt_zeigen') inner += `<div class="dg-action">↓ ${esc((a.args && (a.args.hinweis || a.args.id)) || 'Abschnitt')}</div>`;
        }
        if (inner) h += `<div class="dg-msg dg-bot">${linkIsins(inner)}</div>`;
      }
    }
    if (view.busy) {
      if (view.partial) h += `<div class="dg-msg dg-bot">${linkIsins(md(view.partial))}</div>`;
      const what = (view.running || []).map((n) => TOOL_LABEL[n] || n)[0];
      h += `<div class="dg-work"><span class="dg-dots">${esc(what ? 'Assistent ' + what : 'Assistent denkt nach')}</span></div>`;
    }
    if (view.failure && !view.busy) h += `<div class="dg-err">Die letzte Antwort ist nicht zustande gekommen${view.failure.reason === 'aborted' ? ' (abgebrochen)' : ''}. Versuch es bitte noch einmal.</div>`;
    if (err) h += `<div class="dg-err">${esc(err)}</div>`;
    log.innerHTML = h;
    if (atBottom || view.busy) log.scrollTop = log.scrollHeight;
    chips.innerHTML = view.items.length ? '' : (SUGGEST[PAGE] || SUGGEST.index).map((s) => `<button type="button">${esc(s)}</button>`).join('');
    btn.textContent = view.busy ? 'Stopp' : 'Senden';
    btn.classList.toggle('dg-stop', view.busy);
  }

  // Aktionen des Assistenten ausführen – nur neue, nicht die aus dem Verlauf
  function runActions() {
    const fresh = [];
    for (const it of view.items) for (const a of it.actions || []) if (!seen.has(a.id)) { seen.add(a.id); fresh.push(a); }
    ss.set('dg_seen', JSON.stringify([...seen].slice(-300)));
    for (const a of fresh) {
      const args = a.args || {};
      if (a.tool === 'abschnitt_zeigen') {
        const el = document.getElementById(String(args.id || ''));
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('dg-flash'); setTimeout(() => el.classList.remove('dg-flash'), 2400); }
      } else if (a.tool === 'seite_einstellen') {
        const target = (args.seite && /^[a-z]+$/.test(args.seite) ? args.seite : PAGE) + '.html';
        const q = new URLSearchParams(target === PAGE + '.html' ? location.search : '');
        // gemeinsame Werte (z. B. Gehalt) auch beim Seitenwechsel mitnehmen
        if (target !== PAGE + '.html') new URLSearchParams(location.search).forEach((v, k) => { if (['salary', 'years', 'start', 'rate', 'dyn', 'inf', 'startAge', 'endAge'].includes(k)) q.set(k, v); });
        Object.entries(args.einstellungen || {}).forEach(([k, v]) => { if (/^[A-Za-z0-9]{1,20}$/.test(k)) q.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v)); });
        ss.set('dg_after', JSON.stringify({ grund: args.grund || '', at: Date.now() }));
        ss.set('dg_open', '1');
        location.href = target + '?' + q.toString() + location.hash;
        return;
      }
    }
  }

  function connect() {
    if (es) return;
    es = new EventSource('api/stream');
    es.onmessage = (ev) => {
      try { view = JSON.parse(ev.data); } catch (e) { return; }
      err = ''; offline = false;
      if (seen === null) {
        // Beim ersten Laden: alles Bisherige gilt als erledigt, außer eine Aktion kam gerade erst (z. B. vor dem Neuladen)
        const stored = JSON.parse(ss.get('dg_seen') || '[]');
        seen = new Set(stored);
        if (!stored.length) for (const it of view.items) for (const a of it.actions || []) seen.add(a.id);
      }
      render();
      runActions();
    };
    es.onerror = () => {
      if (es && es.readyState === 2) { es = null; offline = true; err = 'Der Assistent ist gerade nicht erreichbar.'; render(); setTimeout(() => { if (!panel.hidden) connect(); }, 5000); }
    };
  }

  async function sendMessage(text, auto) {
    text = String(text || '').trim();
    if (!text) return;
    err = '';
    if (!auto) { view.items = view.items.concat([{ id: 'local', role: 'user', text }]); view.busy = true; render(); }
    try {
      const r = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ message: text, page: PAGE, state: pageState(), summary: pageSummary(), profile: profileText(), auto: !!auto, requestId: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)) }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Fehler ' + r.status); }
      if (!es) connect();
    } catch (e) { err = e.message || 'Senden fehlgeschlagen.'; view.busy = false; render(); }
  }

  function open() {
    panel.hidden = false; fab.hidden = true; document.body.classList.add('dg-open'); ss.set('dg_open', '1');
    connect(); render(); setTimeout(() => ta.focus(), 50);
  }
  function close() { panel.hidden = true; fab.hidden = false; document.body.classList.remove('dg-open'); ss.del('dg_open'); }

  fab.addEventListener('click', open);
  panel.querySelector('[data-close]').addEventListener('click', close);
  panel.querySelector('[data-new]').addEventListener('click', async () => {
    await fetch('api/reset', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    if (es) { es.close(); es = null; } view = { busy: false, items: [], partial: '' }; seen = new Set(); ss.del('dg_seen'); connect(); render();
  });
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) sendMessage(b.textContent); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (view.busy) { fetch('api/abort', { method: 'POST', credentials: 'same-origin' }).catch(() => {}); return; }
    const t = ta.value; ta.value = ''; ta.style.height = ''; sendMessage(t);
  });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && document.activeElement && panel.contains(document.activeElement)) close(); });

  // Andere Seiten können eine Frage vorbereiten (z. B. „Vom Assistenten analysieren lassen“)
  const askPending = () => { const q = ss.get('dg_ask'); if (q) { ss.del('dg_ask'); open(); sendMessage(q); } };
  window.addEventListener('dg-ask', askPending);

  // Nach einer Einstellungsänderung durch den Assistenten: Panel offen lassen und ihn die neuen Ergebnisse erklären lassen
  if (ss.get('dg_open')) open();
  const after = ss.get('dg_after');
  if (after) {
    ss.del('dg_after');
    try {
      const a = JSON.parse(after);
      if (Date.now() - a.at < 60_000) setTimeout(() => sendMessage(`Die Seite ist jetzt eingestellt (${a.grund || 'neue Einstellungen'}). Erkläre mir kurz die neuen Ergebnisse.`, true), 600);
    } catch (e) { /* egal */ }
  }
})();
