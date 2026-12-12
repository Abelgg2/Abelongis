// Panel de letras estilo Apple Music sobre el reproductor web de Amazon Music.
(() => {
  if (window.__letrasContent) return;
  window.__letrasContent = true;
  const { parseLRC, activeIndex, autoSync, parseLyricsfile, estimateWords } = window.LetrasLRC;

  const prefs = { open: true, mode: 'panel', fontSize: 28, offset: 0, offsets: {}, fill: true, versions: {} };
  const state = {
    key: '', title: '', artist: '', artwork: '',
    lines: [], plain: false, status: 'idle', candidates: [], cand: 0,
    current: -2, userScrollUntil: 0, src: '',
  };
  // Reloj de reproducción: base + tiempo transcurrido desde baseAt.
  const clock = { base: 0, baseAt: 0, paused: true, rate: 1, valid: false, key: '' };

  const songOffset = () => (state.key in prefs.offsets ? prefs.offsets[state.key] : prefs.offset);
  function setSongOffset(v) {
    v = Math.round(v * 100) / 100;
    prefs.offsets[state.key] = v;
    prefs.offset = v; // también sirve de punto de partida para la próxima canción
    const keys = Object.keys(prefs.offsets);
    if (keys.length > 400) delete prefs.offsets[keys[0]];
  }
  function clockNow(now = performance.now()) {
    return clock.base + (clock.paused ? 0 : (now - clock.baseAt) / 1000 * clock.rate);
  }

  // ---------- Interfaz (shadow DOM para no chocar con los estilos de Amazon) ----------
  const host = document.createElement('div');
  host.id = 'letras-amazon-root';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; }
    .fab { position: fixed; right: 20px; bottom: 104px; z-index: 2147483646; border: 0; cursor: pointer;
      background: rgba(30,30,30,.85); color: #fff; font: 600 13px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
      padding: 10px 14px; border-radius: 999px; box-shadow: 0 6px 24px rgba(0,0,0,.35); backdrop-filter: blur(12px); display: flex; gap: 6px; align-items: center; }
    .fab:hover { background: rgba(60,60,60,.9); }
    .panel { position: fixed; z-index: 2147483647; overflow: hidden; color: #fff; border-radius: 18px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
      box-shadow: 0 20px 60px rgba(0,0,0,.5); display: none; flex-direction: column; background: #111; }
    .panel.open { display: flex; }
    .panel.panel-mode { right: 16px; top: 72px; bottom: 100px; width: min(440px, 42vw); }
    .panel.full-mode { inset: 0; border-radius: 0; }
    .bg { position: absolute; inset: -20%; background-size: cover; background-position: center; filter: blur(60px) saturate(1.6) brightness(.55);
      transform: scale(1.1); transition: background-image .8s; z-index: 0; }
    .bg::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.15), rgba(0,0,0,.45)); }
    .head { position: relative; z-index: 2; display: flex; align-items: center; gap: 12px; padding: 14px 14px 10px 16px; }
    .art { width: 44px; height: 44px; border-radius: 8px; background: #333 center/cover; flex: none; box-shadow: 0 4px 14px rgba(0,0,0,.4); }
    .meta { flex: 1; min-width: 0; }
    .t { font-weight: 700; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .a { font-size: 13px; opacity: .7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .btns { display: flex; gap: 4px; }
    .btn { border: 0; background: rgba(255,255,255,.12); color: #fff; border-radius: 8px; height: 28px; min-width: 28px; padding: 0 8px;
      font-weight: 600; font-size: 12px; font-family: inherit; cursor: pointer; white-space: nowrap; }
    .btn:hover { background: rgba(255,255,255,.25); }
    .sub { position: relative; z-index: 2; display: flex; flex-wrap: wrap; gap: 6px; row-gap: 6px; align-items: center; padding: 0 16px 8px; font-size: 11px; opacity: .75; white-space: nowrap; }
    .sub .sep { flex-basis: 100%; height: 0; }
    .sub .btn { height: 22px; min-width: 22px; font-size: 11px; padding: 0 6px; }
    .viewport { position: relative; z-index: 1; flex: 1; overflow: hidden; cursor: default;
      -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 12%, #000 80%, transparent 100%);
              mask-image: linear-gradient(180deg, transparent 0, #000 12%, #000 80%, transparent 100%); }
    .scroller { position: absolute; left: 0; right: 0; top: 0; padding: 0 28px 60vh; transition: transform .7s cubic-bezier(.22,.8,.24,1); will-change: transform; }
    .full-mode .scroller { padding-left: max(28px, 12vw); padding-right: max(28px, 12vw); }
    .line { font-weight: 800; line-height: 1.22; letter-spacing: -.01em; margin: 0 0 .7em; color: #fff; opacity: .3;
      transform-origin: left center; transition: opacity .3s, transform .4s cubic-bezier(.22,.8,.24,1), filter .4s; cursor: pointer; }
    .line:hover { opacity: .6; }
    .line.past { opacity: .22; }
    .line.active { opacity: 1; transform: scale(1.03); filter: none !important; }
    /* Palabra por palabra: cada palabra se ilumina de izquierda a derecha y
       sube un poquito mientras se canta, como en Apple Music. */
    .w { display: inline-block; white-space: pre; transition: transform .5s cubic-bezier(.22,.8,.24,1), text-shadow .4s; }
    .line.active.fill .w { color: transparent; -webkit-background-clip: text; background-clip: text;
      background-image: linear-gradient(90deg, #fff calc(var(--p, 0) * 130% - 30%), rgba(255,255,255,.42) calc(var(--p, 0) * 130%));
      background-size: 100% 100%; }
    .line.active.fill .w.on { transform: translateY(-0.045em); }
    .line.active.fill .w.done { filter: drop-shadow(0 0 10px rgba(255,255,255,.25)); }
    .line.active:not(.fill) { text-shadow: 0 0 24px rgba(255,255,255,.18); }
    .clock { margin-left: auto; font-variant-numeric: tabular-nums; opacity: .7; }
    .line.far { filter: blur(1.6px); }
    .line.empty { height: .6em; }
    .dots { display: flex; gap: .3em; height: 1em; align-items: center; }
    .dots span { width: .3em; height: .3em; border-radius: 50%; background: #fff; opacity: .3; }
    .line.active .dots span { animation: pulse 1.4s infinite ease-in-out; }
    .line.active .dots span:nth-child(2) { animation-delay: .2s; }
    .line.active .dots span:nth-child(3) { animation-delay: .4s; }
    @keyframes pulse { 0%,100% { opacity: .3; transform: scale(.85); } 50% { opacity: 1; transform: scale(1.15); } }
    .plain .line { opacity: .9; cursor: default; filter: none; }
    .msg { position: relative; z-index: 2; padding: 40px 28px; font-size: 18px; font-weight: 600; opacity: .8; line-height: 1.4; }
    .credit { position: relative; z-index: 2; font-size: 10px; opacity: .5; padding: 6px 16px 10px; }
    .credit a { color: inherit; }
  </style>
  <button class="fab" title="Mostrar/ocultar letras">🎤 Letras</button>
  <div class="panel panel-mode">
    <div class="bg"></div>
    <div class="head">
      <div class="art"></div>
      <div class="meta"><div class="t">—</div><div class="a"></div></div>
      <div class="btns">
        <button class="btn" data-act="smaller" title="Letra más pequeña">A−</button>
        <button class="btn" data-act="bigger" title="Letra más grande">A+</button>
        <button class="btn" data-act="mode" title="Pantalla completa">⤢</button>
        <button class="btn" data-act="close" title="Cerrar">✕</button>
      </div>
    </div>
    <div class="sub">
      <span>Sincronía:</span>
      <button class="btn" data-act="earlier" title="La letra va adelantada: retrásala 0,25 s (Alt+←)">−0,25 s</button>
      <span class="off">+0,00 s</span>
      <button class="btn" data-act="later" title="La letra va atrasada: adelántala 0,25 s (Alt+→)">+0,25 s</button>
      <span class="sep"></span>
      <button class="btn" data-act="version" title="Probar otra versión de la letra (si va mal sincronizada)">Otra versión</button>
      <button class="btn" data-act="fill" title="Iluminar palabra por palabra al ritmo del canto">Por palabra</button>
      <span class="kind"></span>
      <button class="btn" data-act="diag" title="Copia datos técnicos para enviarlos si la sincronización falla">Diagnóstico</button>
      <span class="clock" title="Tiempo que lee la extensión; compáralo con el de Amazon Music"></span>
    </div>
    <div class="viewport"><div class="scroller"></div><div class="msg" hidden></div></div>
    <div class="credit">Letras de <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a></div>
  </div>`;

  const $ = (s) => shadow.querySelector(s);
  const fab = $('.fab'), panel = $('.panel'), scroller = $('.scroller'), viewport = $('.viewport'), msg = $('.msg');

  function mount() { if (!host.isConnected) document.documentElement.appendChild(host); }
  mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true });

  function applyPrefs() {
    panel.classList.toggle('open', prefs.open);
    panel.classList.toggle('full-mode', prefs.mode === 'full');
    panel.classList.toggle('panel-mode', prefs.mode !== 'full');
    $('[data-act="mode"]').textContent = prefs.mode === 'full' ? '⤡' : '⤢';
    const fs = prefs.mode === 'full' ? Math.round(prefs.fontSize * 1.5) : prefs.fontSize;
    scroller.style.fontSize = fs + 'px';
    const o = songOffset();
    $('.off').textContent = (o >= 0 ? '+' : '') + o.toFixed(2).replace('.', ',') + ' s';
    $('[data-act="fill"]').style.opacity = prefs.fill ? '1' : '.5';
    $('[data-act="version"]').hidden = (state.views || []).length < 2;
    state.current = -2; // forzar re-centrado
  }
  function savePrefs() { applyPrefs(); try { chrome.storage.local.set({ prefs }); } catch (_) {} }
  try {
    chrome.storage.local.get('prefs', (r) => { if (r && r.prefs) Object.assign(prefs, r.prefs); applyPrefs(); });
  } catch (_) { applyPrefs(); }

  fab.addEventListener('click', () => { prefs.open = !prefs.open; savePrefs(); });
  shadow.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'close') prefs.open = false;
    if (act === 'mode') prefs.mode = prefs.mode === 'full' ? 'panel' : 'full';
    if (act === 'bigger') prefs.fontSize = Math.min(56, prefs.fontSize + 2);
    if (act === 'smaller') prefs.fontSize = Math.max(14, prefs.fontSize - 2);
    if (act === 'earlier') setSongOffset(songOffset() - 0.25);
    if (act === 'later') setSongOffset(songOffset() + 0.25);
    if (act === 'fill') prefs.fill = !prefs.fill;
    if (act === 'version') { nextVersion(); return; }
    if (act === 'diag') { window.postMessage({ source: 'letras-content', type: 'diag' }, location.origin); return; }
    savePrefs();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && prefs.open && prefs.mode === 'full') { prefs.mode = 'panel'; savePrefs(); }
    if (e.altKey && prefs.open && state.key && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      setSongOffset(songOffset() + (e.key === 'ArrowRight' ? 0.25 : -0.25)); savePrefs(); e.preventDefault();
    }
  });
  chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'toggle') { prefs.open = !prefs.open; savePrefs(); } });

  // Desplazamiento manual: pausa el auto-scroll unos segundos.
  let manualY = 0;
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (Date.now() > state.userScrollUntil) manualY = currentY;
    manualY -= e.deltaY;
    state.userScrollUntil = Date.now() + 3500;
    scroller.style.transition = 'none';
    scroller.style.transform = `translateY(${manualY}px)`;
  }, { passive: false });

  scroller.addEventListener('click', (e) => {
    const el = e.target.closest('.line');
    if (!el || state.plain || el.dataset.time === undefined) return;
    const t = parseFloat(el.dataset.time) - songOffset() + 0.05;
    window.postMessage({ source: 'letras-content', type: 'seek', time: Math.max(0, t) }, location.origin);
    state.userScrollUntil = 0;
  });

  function showMessage(text) {
    scroller.innerHTML = '';
    msg.hidden = !text;
    msg.textContent = text || '';
  }

  function render() {
    msg.hidden = true;
    scroller.innerHTML = '';
    viewport.classList.toggle('plain', state.plain);
    const frag = document.createDocumentFragment();
    state.lines.forEach((l, i) => {
      const d = document.createElement('div');
      d.className = 'line';
      d.dataset.i = i;
      if (!state.plain) d.dataset.time = l.time;
      if (l.dots) d.innerHTML = '<div class="dots"><span></span><span></span><span></span></div>';
      else if (!l.text) d.classList.add('empty');
      else if (l.words && l.words.length) {
        l.words.forEach((w) => {
          const sp = document.createElement('span');
          sp.className = 'w';
          sp.textContent = w.text;
          d.appendChild(sp);
        });
      } else d.textContent = l.text;
      frag.appendChild(d);
    });
    scroller.appendChild(frag);
    scroller.style.transition = 'none';
    scroller.style.transform = 'translateY(0px)';
    currentY = 0;
    state.current = -2;
    $('.kind').textContent = state.plain ? '· letra sin sincronizar' : '';
    applyPrefs();
  }

  // Convierte líneas LRC añadiendo "puntos" en introducciones y pausas largas.
  function withInterludes(lines) {
    const out = [];
    if (lines.length && lines[0].time > 3) out.push({ time: 0, text: '', dots: true });
    lines.forEach((l, i) => {
      const next = lines[i + 1];
      if (!l.text && next && next.time - l.time > 5) out.push({ time: l.time, text: '', dots: true });
      else out.push(l);
    });
    return out;
  }

  // "Vistas" de la letra: la automática (si la hay) y cada versión distinta.
  // state.views = [{ id, label, lines, plain }]
  const vid = (c) => String(c.id || (c.syncedLyrics || '').length + ':' + (c.syncedLyrics || '').slice(0, 80));
  function showView(i, remember) {
    const v = state.views[i];
    state.view = i;
    state.lines = v.plain ? v.lines : estimateWords(withInterludes(v.lines));
    state.plain = !!v.plain;
    state.status = 'ready';
    render();
    $('.kind').textContent = v.label;
    if (remember && state.key) {
      prefs.versions[state.key] = v.id;
      const keys = Object.keys(prefs.versions);
      if (keys.length > 400) delete prefs.versions[keys[0]];
      savePrefs();
    }
  }

  function nextVersion() {
    if (state.views.length < 2) return;
    showView((state.view + 1) % state.views.length, true);
  }

  async function loadLyrics(info) {
    state.status = 'loading';
    state.lines = []; state.plain = false; state.candidates = []; state.views = []; state.view = 0;
    applyPrefs();
    showMessage('Buscando letra…');
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'getLyrics', title: info.title, artist: info.artist, album: info.album, duration: info.duration });
    } catch (e) {
      res = { ok: false, error: String(e) };
    }
    if (state.key !== info.key) return; // cambió la canción mientras buscábamos
    if (!res || !res.ok) { state.status = 'error'; showMessage('No se pudo conectar con LRCLIB. Se intentará de nuevo en la próxima canción.'); return; }
    state.candidates = res.candidates || [];
    if (!state.candidates.length) { state.status = 'none'; showMessage('No encontramos la letra de esta canción.'); return; }

    // Versiones sincronizadas distintas (las copias exactas cuentan una sola vez).
    const seen = new Set();
    const synced = [];
    for (const c of state.candidates) {
      const wordLines = c.lyricsfile ? parseLyricsfile(c.lyricsfile) : null;
      const hasWords = !!(wordLines && wordLines.some((l) => l.wordSync));
      if (!c.syncedLyrics && !hasWords) continue;
      const sig = (hasWords ? c.lyricsfile : c.syncedLyrics).replace(/\s+/g, ' ').trim();
      if (seen.has(sig)) continue;
      seen.add(sig);
      synced.push({ c, lines: hasWords ? wordLines : parseLRC(c.syncedLyrics), duration: c.duration, wordSync: hasWords });
    }
    if (!synced.length) {
      const c = state.candidates[0];
      if (c.instrumental && !c.plainLyrics) { state.status = 'none'; showMessage('♪ Canción instrumental'); return; }
      state.views = [{ id: vid(c), label: '· letra sin sincronizar', plain: true,
        lines: (c.plainLyrics || '').split(/\r?\n/).map((text) => ({ time: 0, text: text.trim() })) }];
      showView(0, false);
      return;
    }
    // Solo votan las que duran lo mismo que la canción (±3 s).
    const near = synced.filter((v) => !info.duration || !v.duration || Math.abs(v.duration - info.duration) <= 3);
    const pool = near.length ? near : synced;
    const auto = autoSync(pool, info.duration);
    const views = [];
    const wordVersion = pool.find((v) => v.wordSync);
    if (wordVersion) {
      // Con tiempos reales por palabra no hace falta votar: es la más precisa.
      views.push({ id: 'auto', lines: wordVersion.lines, label: '· sincronía palabra por palabra' });
    } else if (auto && pool.length > 1) {
      views.push({ id: 'auto', lines: auto.lines,
        label: auto.voted ? `· sincronía automática (${auto.used} versiones)` : '· mejor versión (automática)' });
    }
    synced.forEach((v, i) => views.push({ id: vid(v.c), lines: v.lines,
      label: `· versión ${i + 1}/${synced.length}` + (v.wordSync ? ' · por palabra' : '') + (v.duration ? ` (${Math.round(v.duration)} s)` : '') }));
    state.views = views;
    // Si ya elegiste una versión para esta canción, se respeta.
    const saved = prefs.versions[state.key];
    const savedIdx = saved ? views.findIndex((v) => v.id === saved) : -1;
    showView(savedIdx >= 0 ? savedIdx : 0, false);
    if (savedIdx > 0) $('.kind').textContent += ' · elegida por ti';
  }

  async function copyDiag(d) {
    const v = state.views[state.view];
    const report = {
      version: chrome.runtime.getManifest().version, ...d,
      extensionClock: +clockNow().toFixed(3), offset: songOffset(), status: state.status, plain: state.plain,
      lyricsVersion: v ? { view: v.label, n: state.view + 1, of: state.views.length, candidates: state.candidates.map((c) => c.duration) } : null,
      activeLine: state.current >= 0 && state.lines[state.current] ? state.lines[state.current].text : null,
    };
    const text = JSON.stringify(report, null, 1);
    const b = $('[data-act="diag"]');
    try { await navigator.clipboard.writeText(text); b.textContent = '¡Copiado!'; }
    catch (_) { console.log('[Letras] diagnóstico', text); b.textContent = 'Ver consola'; }
    setTimeout(() => { b.textContent = 'Diagnóstico'; }, 2500);
  }

  // ---------- Recepción del estado del reproductor ----------
  let pendingKey = '', pendingSince = 0;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'letras-bridge') return;
    if (e.data.type === 'diag') { copyDiag(e.data.diag); return; }
    const s = e.data.state;
    if (!s.title) return;
    const key = `${s.title}|${s.artist}`;
    if (typeof s.time === 'number') {
      const now = performance.now();
      const sample = s.time + (s.paused ? 0 : (now - s.ts) / 1000 * (s.rate || 1));
      const diff = sample - clockNow(now);
      // Salto (seek, cambio de canción, pausa/reanudar): se aplica al instante.
      // Diferencias pequeñas (ruido de muestreo) se corrigen poco a poco para
      // que la letra no dé tirones.
      if (!clock.valid || key !== clock.key || s.paused !== clock.paused || Math.abs(diff) > 0.3 || s.rate !== clock.rate) {
        clock.base = sample;
      } else {
        clock.base = clockNow(now) + diff * 0.25;
      }
      clock.baseAt = now; clock.paused = s.paused; clock.rate = s.rate || 1; clock.valid = true; clock.key = key;
      state.src = s.src;
    }
    if (key !== state.key) {
      // Esperamos a que la duración esté disponible (mejora la búsqueda), máx. 1,5 s.
      if (pendingKey !== key) { pendingKey = key; pendingSince = performance.now(); }
      if (!s.duration && performance.now() - pendingSince < 1500) return;
      state.key = key; state.title = s.title; state.artist = s.artist; state.artwork = s.artwork;
      $('.t').textContent = s.title;
      $('.a').textContent = s.artist;
      $('.art').style.backgroundImage = s.artwork ? `url("${s.artwork}")` : '';
      $('.bg').style.backgroundImage = s.artwork ? `url("${s.artwork}")` : '';
      state.current = -2;
      loadLyrics({ key, title: s.title, artist: s.artist, album: s.album, duration: s.duration });
    }
  });

  // ---------- Animación ----------
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const LEAD = 0.2;
  let currentY = 0, lastClockText = '';
  // Avance (0..1) de cada palabra de la línea i en el instante t.
  function updateWords(el, i, t) {
    const l = state.lines[i];
    if (!l || !l.words) return;
    const spans = el.children;
    const nextLine = state.lines[i + 1] ? state.lines[i + 1].time : Infinity;
    for (let k = 0; k < l.words.length && k < spans.length; k++) {
      const w = l.words[k];
      let end = w.end != null ? w.end : (l.words[k + 1] ? l.words[k + 1].time : (l.end != null ? l.end : Math.min(nextLine, w.time + 1.2)));
      if (end <= w.time) end = w.time + 0.15;
      const p = Math.max(0, Math.min(1, (t - w.time) / (end - w.time)));
      const sp = spans[k];
      if (sp._p !== p) {
        sp._p = p;
        sp.style.setProperty('--p', p.toFixed(3));
        sp.classList.toggle('on', p > 0);
        sp.classList.toggle('done', p >= 1);
      }
    }
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!prefs.open || !clock.valid) return;
    const raw = clockNow();
    const ct = `${fmt(Math.max(0, raw))} · ${state.src === 'mediaSession' ? 'sesión' : 'audio'}`;
    if (ct !== lastClockText) { $('.clock').textContent = ct; lastClockText = ct; }
    if (state.status !== 'ready' || state.plain || !state.lines.length) return;
    const t = raw + songOffset() + LEAD; // la línea aparece un pelín antes, como en Apple Music
    const idx = activeIndex(state.lines, t);
    const els = scroller.children;
    if (idx >= 0 && els[idx]) {
      const el = els[idx];
      const fill = prefs.fill && !!state.lines[idx].words;
      el.classList.toggle('fill', fill);
      if (fill) updateWords(el, idx, t - LEAD);
    }
    if (state.userScrollUntil && Date.now() > state.userScrollUntil) { state.userScrollUntil = 0; state.current = -2; }
    if (idx === state.current) return;
    state.current = idx;
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      el.classList.toggle('active', i === idx);
      if (i !== idx) el.classList.remove('fill');
      el.classList.toggle('past', i < idx);
      el.classList.toggle('far', Math.abs(i - Math.max(idx, 0)) > 2);
    }
    if (Date.now() < state.userScrollUntil) return;
    const target = els[Math.max(idx, 0)];
    if (target) {
      const anchor = viewport.clientHeight * (prefs.mode === 'full' ? 0.4 : 0.3);
      currentY = Math.round(anchor - target.offsetTop);
      scroller.style.transition = '';
      scroller.style.transform = `translateY(${currentY}px)`;
    }
  }
  requestAnimationFrame(frame);
})();
