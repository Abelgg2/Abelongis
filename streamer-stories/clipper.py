#!/usr/bin/env python3
"""Fuente A: busca los clips más vistos de streamers AUTORIZADOS en Twitch,
los descarga y los convierte a vertical 9:16 para Shorts.

Uso:
  python clipper.py fetch      # guarda output/clips.json con los mejores clips
  python clipper.py download   # descarga los MP4 (requiere yt-dlp)
  python clipper.py vertical   # crea versiones 9:16 con ffmpeg
  python clipper.py all
"""
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

CONFIG_PATH = Path(__file__).with_name("config.json")


def load_config(path=CONFIG_PATH):
    cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    for s in cfg["streamers"]:
        if not s.get("permission", "").strip():
            raise SystemExit(f"'{s['login']}' no tiene 'permission'. Solo se procesan streamers autorizados.")
    return cfg


def _request(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def get_token(cfg):
    body = urllib.parse.urlencode({
        "client_id": cfg["twitch_client_id"],
        "client_secret": cfg["twitch_client_secret"],
        "grant_type": "client_credentials",
    }).encode()
    return _request("https://id.twitch.tv/oauth2/token", data=body)["access_token"]


def twitch_get(cfg, token, endpoint, params):
    url = f"https://api.twitch.tv/helix/{endpoint}?" + urllib.parse.urlencode(params)
    return _request(url, headers={"Client-Id": cfg["twitch_client_id"], "Authorization": f"Bearer {token}"})["data"]


def filter_and_rank(clips, cfg):
    """Filtra por vistas y duración, ordena por vistas y limita por streamer."""
    ok = [c for c in clips
          if c["view_count"] >= cfg["min_views"]
          and cfg["min_seconds"] <= c["duration"] <= cfg["max_seconds"]]
    ok.sort(key=lambda c: c["view_count"], reverse=True)
    return ok[: cfg["clips_per_streamer"]]


def fetch(cfg):
    token = get_token(cfg)
    since = (datetime.now(timezone.utc) - timedelta(days=cfg["days"])).strftime("%Y-%m-%dT%H:%M:%SZ")
    result = []
    for s in cfg["streamers"]:
        users = twitch_get(cfg, token, "users", {"login": s["login"]})
        if not users:
            print(f"! No existe el usuario {s['login']}")
            continue
        raw = twitch_get(cfg, token, "clips", {"broadcaster_id": users[0]["id"], "started_at": since, "first": 100})
        for c in filter_and_rank(raw, cfg):
            result.append({
                "id": c["id"], "streamer": c["broadcaster_name"], "title": c["title"],
                "url": c["url"], "views": c["view_count"], "duration": c["duration"],
                "language": c.get("language"), "created_at": c["created_at"],
                "clipped_by": c["creator_name"], "permission": s["permission"],
            })
    out = Path(cfg["output_dir"]); out.mkdir(exist_ok=True)
    (out / "clips.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(result)} clips guardados en {out/'clips.json'}")
    return result


def download(cfg):
    out = Path(cfg["output_dir"]); raw = out / "raw"; raw.mkdir(parents=True, exist_ok=True)
    for c in json.loads((out / "clips.json").read_text(encoding="utf-8")):
        dest = raw / f"{c['streamer']}_{c['id']}.mp4"
        if dest.exists():
            continue
        subprocess.run(["yt-dlp", "-o", str(dest), c["url"]], check=True)


def vertical_cmd(src, dst):
    """Fondo difuminado + clip centrado: 1080x1920 sin recortar al streamer."""
    vf = ("split[a][b];"
          "[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:5[bg];"
          "[b]scale=1080:-2[fg];"
          "[bg][fg]overlay=(W-w)/2:(H-h)/2")
    return ["ffmpeg", "-y", "-i", str(src), "-vf", vf, "-c:v", "libx264", "-preset", "fast",
            "-crf", "20", "-c:a", "aac", "-b:a", "128k", str(dst)]


def make_vertical(cfg):
    out = Path(cfg["output_dir"]); vert = out / "vertical"; vert.mkdir(parents=True, exist_ok=True)
    for src in sorted((out / "raw").glob("*.mp4")):
        dst = vert / src.name
        if not dst.exists():
            subprocess.run(vertical_cmd(src, dst), check=True, capture_output=True)
            print("OK", dst)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    cfg = load_config()
    if cmd in ("fetch", "all"): fetch(cfg)
    if cmd in ("download", "all"): download(cfg)
    if cmd in ("vertical", "all"): make_vertical(cfg)
