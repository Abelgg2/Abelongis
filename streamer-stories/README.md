# streamer-stories — Fuente A (clips más vistos)

Busca los clips más vistos de streamers **que te dieron permiso**, los descarga y los pasa a 9:16.

## Requisitos
- Python 3.10+, `ffmpeg`, `yt-dlp` (`pip install yt-dlp`)
- App de Twitch gratis en https://dev.twitch.tv/console (Client ID y Secret)

## Uso
1. `cp config.example.json config.json` y rellena credenciales y streamers.
   Cada streamer exige el campo `permission` (dónde/cuándo te autorizó). Sin él, no corre.
2. `python clipper.py fetch`     → `output/clips.json`
3. `python clipper.py download`  → `output/raw/*.mp4`
4. `python clipper.py vertical`  → `output/vertical/*.mp4`
5. Pruebas: `python -m pytest tests`

`config.json` está en .gitignore: no subas tus claves.
