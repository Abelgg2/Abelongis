# Lyrics for Amazon Music

[Español](README.md) · **English**

A Chrome extension that shows the lyrics of the song playing in the Amazon Music
web player, **synced in real time**, with an Apple Music–style full-screen view and
**word-by-word** highlighting.

> **Independent, unofficial project.** It is not made, endorsed by, or affiliated
> with Amazon. "Amazon Music" is mentioned only to say which site it works on.

![Word-by-word lyrics](capturas/captura-palabra-por-palabra.png)
![Full screen](capturas/captura-pantalla-completa.png)

> The extension's interface is in Spanish.

## Installation (developer mode)

The extension is not on the Chrome Web Store yet, so you install it manually:

1. Download `letras-amazon-music.zip` from the [Releases](../../releases/latest)
   page and unzip it into a folder.
   (You can also clone this repository and use the `extension/` folder.)
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**
   (top right).
3. Click **Load unpacked** and choose the unzipped folder
   (the one that contains `manifest.json`).
4. Open <https://music.amazon.com>, play a song and click the **🎤 Letras** button.

It also works in Edge and Brave. Supported domains: music.amazon.com, .es,
.com.mx, .com.br, .co.uk, .de, .fr, .it and .ca.

## Usage

- **🎤 Letras** or the extension icon: show or hide the panel.
- **⤢**: full screen (Esc to exit). **A− / A+**: text size.
- **Click a line**: jump to that point in the song.
- **Automatic sync**: compares every version of the lyrics on LRCLIB with the same
  duration, drops the ones that are off, and uses, for each line, the time most
  versions agree on.
- **−0,25 s / +0,25 s** (or Alt+← / Alt+→): fix lyrics that run ahead or behind
  (handy with Bluetooth headphones). Saved per song.
- **Otra versión** (another version): cycles through the available versions; your
  choice is remembered for that song.
- **Word by word**: the current line lights up word by word. Real per-word timings
  from LRCLIB are used when available; otherwise they are estimated from syllables.
- **Diagnóstico** (diagnostics): copies technical player data (no account data) to
  the clipboard so you can report sync problems.

## Limitations

- **Lyrics come from [LRCLIB](https://lrclib.net)**, a free, community-run
  database. If a song isn't on LRCLIB, or only has unsynced lyrics, it can't be
  shown in sync. Sync quality depends on those lyrics.
- **It doesn't touch the audio.** The extension does not record, download or
  analyze the music; it only reads the title, artist and player position to know
  which line to show.
- If Amazon changes its web player, the extension may stop working until it is
  updated.

## Privacy

Only the song's title, artist, album and duration are sent to LRCLIB to look up
the lyrics. Preferences (text size, offset, chosen version) are stored in your
browser with `chrome.storage`. No analytics, no servers of our own.

## How it works

- `page-bridge.js` reads the song from `navigator.mediaSession` and the page
  player's position (10 times per second, and instantly on every pause, seek or
  track change).
- `background.js` queries LRCLIB (`/api/get`, falling back to `/api/search`).
- `lrc.js` parses LRC lyrics and picks and merges the best versions.
- `content.js` draws the panel, with its own clock that corrects itself smoothly
  so the lyrics don't stutter.

## License

[MIT](LICENSE)
