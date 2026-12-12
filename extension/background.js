// Service worker: consulta LRCLIB (sin problemas de CORS) y guarda caché.
importScripts('lrc.js');
const { cleanTitle, cleanArtist, rank } = self.LetrasLRC;
const API = 'https://lrclib.net/api';
const cache = new Map();

async function getJSON(url) {
  const res = await fetch(url, { headers: { 'Lrclib-Client': 'LetrasAmazonMusic/0.4.0' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('LRCLIB respondió ' + res.status);
  return res.json();
}

function qs(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, v);
  return u.toString();
}

// Reúne todas las versiones candidatas y las ordena. La primera es la que se
// muestra; las demás se pueden probar con el botón "Otra versión".
async function findCandidates({ title, artist, album, duration }) {
  const dur = duration ? Math.round(duration) : undefined;
  const ct = cleanTitle(title), ca = cleanArtist(artist);
  const reqs = [
    getJSON(`${API}/get?${qs({ track_name: title, artist_name: artist, album_name: album, duration: dur })}`),
    getJSON(`${API}/get?${qs({ track_name: ct, artist_name: ca, duration: dur })}`),
    getJSON(`${API}/search?${qs({ track_name: ct, artist_name: ca })}`),
  ];
  const settled = await Promise.allSettled(reqs);
  const all = [];
  for (const s of settled) {
    if (s.status !== 'fulfilled' || !s.value) continue;
    if (Array.isArray(s.value)) all.push(...s.value); else all.push(s.value);
  }
  let ranked = rank(all, { title, artist, duration });
  if (!ranked.some((x) => x.r.syncedLyrics)) {
    const loose = await getJSON(`${API}/search?${qs({ q: `${ct} ${ca}` })}`).catch(() => null);
    ranked = rank(all.concat(loose || []), { title, artist, duration });
  }
  if (!ranked.length && settled.every((s) => s.status === 'rejected')) throw settled[0].reason;
  return ranked.slice(0, 10).map(({ r }) => ({
    id: r.id, syncedLyrics: r.syncedLyrics, plainLyrics: r.plainLyrics, instrumental: r.instrumental,
    trackName: r.trackName, artistName: r.artistName, duration: r.duration,
    lyricsfile: r.hasWordSync ? r.lyricsfile : null, hasWordSync: !!r.hasWordSync,
  }));
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'getLyrics') {
    const key = `${msg.title}|${msg.artist}|${Math.round(msg.duration || 0)}`;
    if (!cache.has(key)) {
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      cache.set(key, findCandidates(msg).catch((e) => { cache.delete(key); throw e; }));
    }
    cache.get(key)
      .then((candidates) => sendResponse({ ok: true, candidates }))
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id) chrome.tabs.sendMessage(tab.id, { type: 'toggle' }).catch(() => {});
});
