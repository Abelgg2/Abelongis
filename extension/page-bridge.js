// Se ejecuta en el contexto de la página (world: MAIN) para ver el reproductor
// real de Amazon Music: los elementos <audio>/<video> (aunque no estén en el
// DOM) y navigator.mediaSession. Envía muestras de tiempo al content script.
(() => {
  if (window.__letrasBridge) return;
  window.__letrasBridge = true;

  const medias = new Map(); // elemento -> último instante en que avanzó
  const track = (el) => { if (el instanceof HTMLMediaElement && !medias.has(el)) { medias.set(el, 0); hook(el); } };

  function hook(el) {
    const urgent = () => send(true);
    for (const ev of ['play', 'playing', 'pause', 'seeked', 'seeking', 'ratechange', 'loadedmetadata', 'durationchange', 'emptied', 'ended', 'waiting'])
      el.addEventListener(ev, urgent);
    el.addEventListener('timeupdate', () => { if (!el.paused) medias.set(el, performance.now()); });
  }

  const origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) { track(this); return origPlay.apply(this, args); };
  document.addEventListener('play', (e) => track(e.target), true);

  // Respaldo: posición publicada por la página vía Media Session.
  let positionState = null;
  try {
    const ms = navigator.mediaSession;
    if (ms && typeof ms.setPositionState === 'function') {
      const orig = ms.setPositionState.bind(ms);
      ms.setPositionState = (st) => {
        positionState = st && typeof st.position === 'number' ? { ...st, at: performance.now() } : null;
        send(true);
        return orig(st);
      };
    }
  } catch (_) { /* ignorar */ }

  // Tiempo transcurrido que muestra la barra del reproductor (precisión de 1 s).
  // Solo se usa para validar qué elemento multimedia es el bueno.
  function domElapsed() {
    const root = document.querySelector('music-player, #transport, footer, [class*="playbackControls"], [class*="transport"]') || document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n, count = 0;
    while ((n = walker.nextNode()) && count < 4000) {
      count++;
      const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(n.nodeValue);
      if (m) return +m[1] * 60 + +m[2];
    }
    return null;
  }

  function trackDuration() {
    if (positionState && positionState.duration > 0) return positionState.duration;
    return null;
  }

  // Elige el reproductor que de verdad suena: el que avanzó más recientemente,
  // con duración parecida a la de la pista y, si hay varios, el más cercano al
  // tiempo que muestra la página.
  let domCache = { at: 0, v: null };
  function activeMedia() {
    for (const el of document.querySelectorAll('audio, video')) track(el);
    const list = [...medias.keys()].filter((el) => el.src || el.currentSrc || el.srcObject);
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    const now = performance.now();
    const dur = trackDuration();
    let dom = null;
    const playing = list.filter((el) => !el.paused && el.readyState >= 2 && !el.muted && el.volume > 0);
    if (playing.length > 1) {
      if (now - domCache.at > 1000) domCache = { at: now, v: domElapsed() };
      dom = domCache.v;
    }
    let best = null, bestScore = -Infinity;
    for (const el of list) {
      let s = 0;
      if (!el.paused) s += 50;
      if (el.muted || el.volume === 0) s -= 30;
      s -= Math.min(30, (now - (medias.get(el) || 0)) / 1000);
      if (dur && isFinite(el.duration)) s -= Math.min(40, Math.abs(el.duration - dur) * 4);
      if (dom !== null) s -= Math.min(40, Math.abs(el.currentTime - dom) * 8);
      if (s > bestScore) { bestScore = s; best = el; }
    }
    return best;
  }

  function info() {
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    if (md && md.title) {
      const art = (md.artwork || []).slice().sort((a, b) => (parseInt(b.sizes) || 0) - (parseInt(a.sizes) || 0))[0];
      return { title: md.title || '', artist: md.artist || '', album: md.album || '', artwork: art ? art.src : '' };
    }
    const bar = document.querySelector('music-horizontal-item[id*="transport"], #transport music-horizontal-item');
    if (bar) return { title: bar.getAttribute('primary-text') || '', artist: bar.getAttribute('secondary-text') || '', album: '', artwork: bar.getAttribute('image-src') || '' };
    return { title: '', artist: '', album: '', artwork: '' };
  }

  function snapshot() {
    const el = activeMedia();
    let time = null, duration = null, paused = true, rate = 1, src = 'none';
    const ps = positionState;
    const elOk = el && isFinite(el.duration) && el.duration > 0;
    const psDur = trackDuration();
    // Si el elemento tiene una duración muy distinta a la de la pista (p. ej.
    // un búfer continuo), confiamos en Media Session.
    if (elOk && !(psDur && Math.abs(el.duration - psDur) > 5 && ps)) {
      time = el.currentTime; duration = el.duration; rate = el.playbackRate || 1; src = 'audio';
      paused = el.paused || el.readyState < 3 || el.seeking; // en espera de datos = no avanzar
    } else if (ps) {
      const playing = navigator.mediaSession.playbackState !== 'paused';
      const r = ps.playbackRate || 1;
      time = ps.position + (playing ? (performance.now() - ps.at) / 1000 * r : 0);
      duration = ps.duration; paused = !playing; rate = r; src = 'mediaSession';
    } else if (el) {
      time = el.currentTime; paused = el.paused; rate = el.playbackRate || 1; src = 'audio';
    }
    return { ...info(), time, duration, paused, rate, src, ts: performance.now() };
  }

  let lastSent = 0;
  function send(urgent) {
    const now = performance.now();
    if (!urgent && now - lastSent < 90) return;
    lastSent = now;
    window.postMessage({ source: 'letras-bridge', type: 'state', state: snapshot() }, location.origin);
  }
  setInterval(() => send(false), 100);

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'letras-content') return;
    if (e.data.type === 'diag') {
      const el = activeMedia();
      const d = {
        url: location.pathname,
        metadata: navigator.mediaSession && navigator.mediaSession.metadata ? { title: navigator.mediaSession.metadata.title, artist: navigator.mediaSession.metadata.artist, album: navigator.mediaSession.metadata.album } : null,
        playbackState: navigator.mediaSession && navigator.mediaSession.playbackState,
        positionState: positionState ? { position: positionState.position, duration: positionState.duration, rate: positionState.playbackRate, ageMs: Math.round(performance.now() - positionState.at) } : null,
        domElapsed: domElapsed(),
        medias: [...medias.keys()].concat([...document.querySelectorAll('audio, video')].filter((x) => !medias.has(x))).map((m) => ({
          tag: m.tagName, chosen: m === el, inDom: m.isConnected, paused: m.paused, muted: m.muted, volume: m.volume,
          t: +m.currentTime.toFixed(3), duration: m.duration, readyState: m.readyState, src: (m.currentSrc || '').slice(0, 30),
        })),
        snapshot: snapshot(),
      };
      window.postMessage({ source: 'letras-bridge', type: 'diag', diag: d }, location.origin);
      return;
    }
    if (e.data.type === 'seek') {
      const el = activeMedia();
      if (el && isFinite(e.data.time)) { try { el.currentTime = e.data.time; } catch (_) {} }
    }
  });
})();
