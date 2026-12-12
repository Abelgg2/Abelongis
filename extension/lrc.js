// Utilidades puras: leer formato LRC, limpiar títulos y elegir la mejor letra.
(function (root) {
  const TIME_RE = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

  function parseLRC(text) {
    if (!text) return [];
    const lines = [];
    let offset = 0;
    for (const raw of text.split(/\r?\n/)) {
      const off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
      if (off) { offset = parseInt(off[1], 10) / 1000; continue; }
      const stamps = [];
      let m;
      TIME_RE.lastIndex = 0;
      let lastIndex = 0;
      while ((m = TIME_RE.exec(raw)) !== null) {
        if (m.index !== lastIndex) break; // solo marcas al inicio de la línea
        stamps.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
        lastIndex = TIME_RE.lastIndex;
      }
      if (!stamps.length) continue;
      const body = raw.slice(lastIndex);
      // LRC mejorado: marcas por palabra <mm:ss.xx>
      const words = [];
      const WORD_RE = /<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>([^<]*)/g;
      let w;
      while ((w = WORD_RE.exec(body)) !== null) {
        words.push({ time: Math.max(0, parseInt(w[1], 10) * 60 + parseFloat(w[2].replace(':', '.')) - offset), text: w[3] });
      }
      const text = body.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();
      for (const t of stamps) lines.push({ time: Math.max(0, t - offset), text, words: words.length ? words : null });
    }
    lines.sort((a, b) => a.time - b.time);
    return lines;
  }

  // Índice de la línea activa para un tiempo dado (búsqueda binaria).
  function activeIndex(lines, t) {
    let lo = 0, hi = lines.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  function cleanTitle(title) {
    return (title || '')
      .replace(/\s*[\[(](?:feat\.?|ft\.?|featuring|with|con)\s[^\])]*[\])]/gi, '')
      .replace(/\s*[\[(][^\])]*(?:explicit|explícito|clean|remaster(?:ed)?|remasterizad[oa]|live|en vivo|version|versión|edit|mono|stereo|deluxe|bonus)[^\])]*[\])]/gi, '')
      .replace(/\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|remasterizad[oa]|live|en vivo|single version|radio edit|versión).*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanArtist(artist) {
    // "Bad Bunny & Jhay Cortez", "A, B", "A feat. B" -> "Bad Bunny"
    return (artist || '').split(/\s*(?:,|&|\sfeat\.?\s|\sft\.?\s|\sx\s|\sy\s|\sand\s)\s*/i)[0].trim();
  }

  function norm(s) {
    return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Puntúa resultados de LRCLIB: prioriza letra sincronizada, duración
  // parecida y coincidencia de título/artista. Devuelve de mejor a peor.
  function rank(results, { title, artist, duration }) {
    const nt = norm(cleanTitle(title)), na = norm(cleanArtist(artist));
    const out = [];
    const seen = new Set();
    for (const r of results || []) {
      if (!r || (!r.syncedLyrics && !r.plainLyrics && !r.instrumental && !r.lyricsfile)) continue;
      const id = r.id || `${r.trackName}|${r.artistName}|${r.duration}|${(r.syncedLyrics || r.plainLyrics || '').length}`;
      if (seen.has(id)) continue;
      seen.add(id);
      let s = 0;
      const rt = norm(cleanTitle(r.trackName || r.name)), ra = norm(r.artistName);
      if (rt === nt) s += 40; else if (rt.includes(nt) || nt.includes(rt)) s += 20; else s -= 30;
      if (na && ra.includes(na)) s += 30; else if (na) s -= 20;
      if (r.syncedLyrics) s += 25;
      if (r.hasWordSync) s += 10;
      if (duration && r.duration) {
        const d = Math.abs(r.duration - duration);
        s += d <= 1 ? 30 : d <= 2 ? 24 : d <= 4 ? 12 : d <= 8 ? 0 : -30;
      }
      out.push({ r, score: s });
    }
    out.sort((a, b) => b.score - a.score);
    return out.filter((x) => x.score >= 20);
  }

  function pickBest(results, q) {
    const ranked = rank(results, q);
    return ranked.length ? ranked[0].r : null;
  }

  const median = (arr) => {
    const a = arr.slice().sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };

  // Combina varias versiones sincronizadas de la misma letra. Para cada línea
  // de la versión base toma la mediana de los tiempos que le dan todas las
  // versiones: así un error de una sola versión (o un desfase global) se
  // corrige solo. Necesita al menos 3 versiones que coincidan en el texto.
  function consensus(versions) {
    const base = versions[0];
    if (!base || versions.length < 3) return { lines: base, used: 1, changed: 0 };
    const key = (t) => norm(t);
    const occ = (lines) => {
      const map = new Map();
      lines.forEach((l) => {
        if (!l.text || l.dots) return;
        const k = key(l.text);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(l.time);
      });
      return map;
    };
    const baseText = base.filter((l) => l.text && !l.dots).length || 1;
    const others = [];
    for (const v of versions.slice(1)) {
      const m = occ(v);
      // ¿Es la misma letra? Al menos 60 % de las líneas deben coincidir.
      const seen = new Map();
      let hits = 0;
      for (const l of base) {
        if (!l.text || l.dots) continue;
        const k = key(l.text), n = seen.get(k) || 0;
        seen.set(k, n + 1);
        if (m.has(k) && m.get(k)[n] !== undefined) hits++;
      }
      if (hits / baseText >= 0.6) others.push(m);
    }
    if (others.length < 2) return { lines: base, used: 1 + others.length, changed: 0 };
    const seen = new Map();
    let changed = 0, lastShift = 0;
    const out = base.map((l) => {
      if (!l.text || l.dots) return { ...l, time: Math.max(0, l.time + lastShift) };
      const k = key(l.text), n = seen.get(k) || 0;
      seen.set(k, n + 1);
      const times = [l.time];
      for (const m of others) { const t = m.has(k) ? m.get(k)[n] : undefined; if (t !== undefined) times.push(t); }
      let t = l.time;
      if (times.length >= 3) {
        const med = median(times);
        if (Math.abs(med - l.time) <= 6) t = med;
      }
      if (Math.abs(t - l.time) > 0.05) changed++;
      lastShift = t - l.time;
      return { ...l, time: t, words: l.words && l.words.map((w) => ({ ...w, time: w.time + (t - l.time) })) };
    });
    for (let i = 1; i < out.length; i++) if (out[i].time < out[i - 1].time) out[i].time = out[i - 1].time + 0.01;
    return { lines: out, used: 1 + others.length, changed };
  }

  // Distancia entre dos versiones: mediana de la diferencia de tiempo en las
  // líneas con el mismo texto. Infinity si casi no comparten líneas.
  function versionDistance(a, b) {
    const idx = (lines) => {
      const map = new Map(), seen = new Map();
      for (const l of lines) {
        if (!l.text || l.dots) continue;
        const k = norm(l.text), n = seen.get(k) || 0;
        seen.set(k, n + 1);
        map.set(k + '#' + n, l.time);
      }
      return map;
    };
    const A = idx(a), B = idx(b);
    const diffs = [];
    for (const [k, t] of A) if (B.has(k)) diffs.push(Math.abs(t - B.get(k)));
    if (diffs.length < 0.6 * Math.min(A.size, B.size) || !diffs.length) return Infinity;
    return median(diffs);
  }

  // Elige la versión que más coincide con las demás (la "central") y la
  // corrige con el consenso. versions: [{ lines, duration }], ya sin copias.
  function autoSync(versions, trackDuration) {
    const n = versions.length;
    if (!n) return null;
    const durPenalty = (v) => (trackDuration && v.duration ? Math.abs(v.duration - trackDuration) : 0);
    if (n <= 2) {
      // Sin forma de votar: la de duración más exacta (empate: la primera).
      let best = 0;
      for (let i = 1; i < n; i++) if (durPenalty(versions[i]) + 0.5 < durPenalty(versions[best])) best = i;
      return { lines: versions[best].lines, base: best, used: n, voted: false };
    }
    const scores = versions.map((v, i) => {
      const d = versions.map((w, j) => (i === j ? null : versionDistance(v.lines, w.lines))).filter((x) => x !== null && isFinite(x));
      if (d.length < 2) return Infinity;
      return median(d) + durPenalty(v) * 0.05;
    });
    let base = 0;
    scores.forEach((sc, i) => { if (sc < scores[base]) base = i; });
    if (!isFinite(scores[base])) return { lines: versions[0].lines, base: 0, used: 1, voted: false };
    // Las versiones muy corridas respecto a la central no votan.
    const voters = versions.filter((v, i) => i !== base && versionDistance(versions[base].lines, v.lines) <= 0.75);
    const ordered = [versions[base]].concat(voters);
    const res = consensus(ordered.map((v) => v.lines));
    return { lines: res.lines, base, used: res.used, voted: res.used >= 3 };
  }

  // Lyricsfile (YAML de LRCLIB) con tiempos por palabra:
  // lines: [{ text, start_ms, end_ms?, words: [{ text, start_ms, end_ms? }] }]
  function scalar(v) {
    v = (v || '').trim();
    if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) { try { return JSON.parse(v); } catch (_) { return v.slice(1, -1); } }
    return v.replace(/\s+#.*$/, '');
  }
  function parseLyricsfile(yaml) {
    if (!yaml) return null;
    const lines = [];
    let section = '', lineDash = -1, wordDash = -1, line = null, word = null, offset = 0;
    for (const raw of yaml.split(/\r?\n/)) {
      if (!raw.trim() || raw.trim().startsWith('#')) continue;
      if (/^\S/.test(raw)) { section = raw.split(':')[0].trim(); continue; }
      if (section === 'metadata') {
        const m = /^\s+offset_ms:\s*(-?\d+)/.exec(raw);
        if (m) offset = parseInt(m[1], 10) / 1000;
        continue;
      }
      if (section !== 'lines') continue;
      const m = /^(\s*)(-\s+)?([A-Za-z_]+):\s?(.*)$/.exec(raw);
      if (!m) continue;
      const ind = m[1].length;
      const key = m[3], val = scalar(m[4]);
      if (m[2]) {
        if (lineDash < 0 || ind <= lineDash) {
          lineDash = ind; line = { text: '', start: null, end: null, words: [] }; lines.push(line); word = null;
        } else {
          wordDash = ind; word = { text: '', start: null, end: null }; line && line.words.push(word);
        }
      } else if (word && wordDash >= 0 && ind > wordDash + 1 && key !== 'words') {
        // clave de la palabra actual
      } else {
        word = key === 'words' ? null : word;
        if (key !== 'words' && !(wordDash >= 0 && ind > wordDash)) word = null;
      }
      const target = word || line;
      if (!target) continue;
      if (key === 'text') target.text = val;
      else if (key === 'start_ms') target.start = parseInt(val, 10) / 1000;
      else if (key === 'end_ms') target.end = parseInt(val, 10) / 1000;
    }
    const out = [];
    for (const l of lines) {
      if (l.start === null || isNaN(l.start)) continue;
      const words = l.words.filter((w) => w.start !== null && !isNaN(w.start))
        .map((w) => ({ time: Math.max(0, w.start - offset), end: w.end !== null ? w.end - offset : null, text: w.text }));
      out.push({ time: Math.max(0, l.start - offset), end: l.end !== null ? l.end - offset : null,
        text: (l.text || words.map((w) => w.text).join('')).replace(/\s+/g, ' ').trim(),
        words: words.length ? words : null, wordSync: words.length > 0 });
    }
    out.sort((a, b) => a.time - b.time);
    return out.length ? out : null;
  }

  // Sílabas aproximadas (español/inglés): grupos de vocales.
  function syllables(word) {
    const w = (word || '').toLowerCase().replace(/[^a-záéíóúüñàèìòùâêîôû']/g, '');
    const m = w.match(/[aeiouyáéíóúüàèìòùâêîôû]+/g);
    let n = m ? m.length : 1;
    // "e" muda del inglés: "like", "time", "popped".
    if (n > 1 && (/[^aeiouyl]e$/.test(w) || /[^aeiouytd]ed$/.test(w))) n--;
    return Math.max(1, n);
  }

  // Para letras con tiempo solo por línea, reparte el tiempo de la línea entre
  // sus palabras según sus sílabas, para que se iluminen al ritmo del canto.
  function estimateWords(lines) {
    return lines.map((l, i) => {
      if (!l.text || l.dots || (l.words && l.words.length)) return l;
      const next = lines[i + 1] ? lines[i + 1].time : l.time + 6;
      const avail = Math.max(0.3, next - l.time);
      const parts = l.text.split(/(\s+)/).filter((x) => x.length);
      const tokens = [];
      for (const p of parts) { if (/^\s+$/.test(p) && tokens.length) tokens[tokens.length - 1].text += p; else if (!/^\s+$/.test(p)) tokens.push({ text: p }); }
      const syl = tokens.map((t) => syllables(t.text));
      // La última palabra de una frase suele alargarse: le damos más peso.
      if (syl.length) syl[syl.length - 1] += 1;
      const total = syl.reduce((a, b) => a + b, 0);
      // Ritmo de canto tranquilo (~3 sílabas/s). Si la línea siguiente llega
      // pronto, la frase ocupa casi todo el hueco; si hay una pausa larga
      // después, no se estira más de la cuenta.
      const expected = total / 3;
      const dur = avail <= expected * 1.8 ? avail * 0.9 : Math.min(avail * 0.85, expected * 1.4);
      let t = l.time;
      const words = tokens.map((tk, k) => { const w = { time: t, text: tk.text, end: t + dur * syl[k] / total }; t = w.end; return w; });
      return { ...l, words, estimated: true };
    });
  }

  const api = { parseLRC, activeIndex, cleanTitle, cleanArtist, pickBest, rank, norm, consensus, autoSync, versionDistance, parseLyricsfile, estimateWords, syllables };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LetrasLRC = api;
})(typeof self !== 'undefined' ? self : this);
