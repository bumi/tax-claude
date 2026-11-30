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
    pct: (v, d = 1) => (v * 100).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %',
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
    // deterministischer Zufallsgenerator (für reproduzierbare Simulationen)
    rng: seed => () => {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    },
  };
})();
