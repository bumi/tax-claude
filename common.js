// Gemeinsame Helfer für alle Seiten
(function () {
  'use strict';
  const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  const eurF = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const eur2F = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

  window.U = {
    $: id => document.getElementById(id),
    esc: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    eur: v => eurF.format(Math.round(v)),
    eur2: v => eur2F.format(v),
    num: v => nf0.format(Math.round(v)),
    // Prozent aus Anteil (0.123 → "12,3 %")
    pct: (v, d = 1) => (v * 100).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−') + ' %',
    // Prozent aus Prozentzahl (12.3 → "12,3 %")
    pp: (v, d = 1) => v.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: d }).replace('-', '−') + ' %',
    short: v => {
      const a = Math.abs(v);
      if (a >= 1e6) return (v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio. €';
      if (a >= 1e3) return Math.round(v / 1e3).toLocaleString('de-DE') + ' T€';
      return Math.round(v) + ' €';
    },
    // „schöne" Achsenschritte
    niceStep: (max, n = 4) => {
      const raw = max / n || 1, mag = Math.pow(10, Math.floor(Math.log10(raw))), k = raw / mag;
      return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * mag;
    },
    // Toggle-Button (aria-pressed) verdrahten
    toggle: (el, get, set) => {
      const sync = () => el.setAttribute('aria-pressed', String(!!get()));
      el.addEventListener('click', () => { set(!get()); sync(); });
      sync();
    },
    // Einstellungen im Link: schema = [[name, typ, erlaubte Werte?], …]; Typen: n Zahl, b ja/nein, s Text, c Crash-Liste
    share: {
      // Werte, die mehrere Rechner kennen; sie werden über die Links zwischen den Seiten weitergegeben
      COMMON: ['salary', 'years', 'start', 'rate', 'dyn', 'inf', 'crashMode', 'crashList', 'seed', 'startAge', 'endAge'],
      _carry: null,
      _query() {
        const q = {};
        if (typeof location === 'undefined' || !location.search) return q;
        location.search.slice(1).split('&').forEach(p => { const i = p.indexOf('='); if (i > 0) { try { q[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1).replace(/\+/g, ' ')); } catch (e) { /* ungültig */ } } });
        return q;
      },
      // Gemeinsame Werte aus dem Aufruf-Link, die diese Seite selbst nicht kennt: unverändert weiterreichen
      carry(schema) {
        if (U.share._carry) return U.share._carry;
        const q = U.share._query(), own = schema.map(x => x[0]), out = {};
        U.share.COMMON.forEach(k => { if (k in q && !own.includes(k) && /^[\w:,.\-]{1,400}$/.test(q[k])) out[k] = q[k]; });
        U.share._carry = out;
        return out;
      },
      read(schema) {
        const out = {};
        U.share.carry(schema);
        if (typeof location === 'undefined' || !location.search) return out;
        const q = U.share._query();
        schema.forEach(([k, t, allowed]) => {
          if (!(k in q)) return;
          const v = q[k];
          if (t === 'n') { const x = Number(v); if (v !== '' && isFinite(x)) out[k] = x; }
          else if (t === 'b') out[k] = v === '1';
          else if (t === 's') { if (!allowed || allowed.includes(v)) out[k] = v; }
          else if (t === 'c') out[k] = v ? v.split(',').map(e => { const [id, y] = e.split(':'); return { id, year: Number(y) }; }).filter(e => e.id && isFinite(e.year) && e.year >= 1 && e.year <= 100).slice(0, 30) : [];
        });
        return out;
      },
      _parts(schema, obj, onlyCommon) {
        const parts = [];
        schema.forEach(([k, t]) => {
          if (onlyCommon && !U.share.COMMON.includes(k)) return;
          const v = obj[k];
          if (v === undefined || v === null) return;
          const val = t === 'b' ? (v ? '1' : '0') : t === 'c' ? v.map(e => e.id + ':' + e.year).join(',') : String(v);
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(val));
        });
        const carried = U.share.carry(schema);
        Object.keys(carried).forEach(k => parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(carried[k])));
        return parts.join('&');
      },
      url(schema, obj) {
        if (typeof location === 'undefined') return '';
        return location.origin + location.pathname + '?' + U.share._parts(schema, obj, false);
      },
      // Links zu den anderen Rechnern tragen die gemeinsamen Werte mit
      links(schema, obj) {
        if (typeof document === 'undefined' || !document.querySelectorAll) return;
        const q = U.share._parts(schema, obj, true);
        document.querySelectorAll('a[href]').forEach(a => {
          const m = (a.getAttribute('href') || '').match(/^(index|steuern|vermoegen|portfolio|kosten|gedanken|mein-vermoegen|beispiele)\.html(?:\?[^#]*)?(#.*)?$/);
          if (!m) return;
          a.setAttribute('href', m[1] + '.html' + (q ? '?' + q : '') + (m[2] || ''));
        });
      },
      // Adresszeile leise mitführen (ohne neuen Verlaufseintrag)
      sync(schema, obj) {
        if (typeof history === 'undefined' || !history.replaceState) return;
        clearTimeout(U._shareT);
        U._shareT = setTimeout(() => {
          try { history.replaceState(null, '', U.share.url(schema, obj) + (location.hash || '')); } catch (e) { /* z. B. file:// */ }
          U.share.links(schema, obj);
        }, 300);
      },
      // Knopf „Link kopieren“; ohne Zwischenablage wird der Link zum Markieren angezeigt
      button(btn, field, getUrl) {
        if (!btn) return;
        const label = btn.textContent;
        btn.addEventListener('click', () => {
          const url = getUrl();
          const done = ok => { btn.textContent = ok ? 'Link kopiert ✓' : 'Link markieren und kopieren:'; setTimeout(() => { btn.textContent = label; }, 2500); };
          if (field) { field.value = url; }
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(() => done(true), () => { if (field) { field.hidden = false; field.select(); } done(false); });
          } else { if (field) { field.hidden = false; field.select(); } done(false); }
        });
      },
    },
    // deterministischer Zufallsgenerator (für reproduzierbare Simulationen)
    rng: seed => () => {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    },
  };
})();
