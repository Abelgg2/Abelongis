import json, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
import clipper

CFG = {"min_views": 50, "min_seconds": 8, "max_seconds": 60, "clips_per_streamer": 2}

def clip(views, dur): return {"view_count": views, "duration": dur}

def test_filter_and_rank():
    clips = [clip(10, 30), clip(500, 30), clip(900, 5), clip(300, 20), clip(800, 45), clip(700, 90)]
    r = clipper.filter_and_rank(clips, CFG)
    assert [c["view_count"] for c in r] == [800, 500]

def test_requires_permission():
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "c.json"
        p.write_text(json.dumps({"streamers": [{"login": "x", "permission": ""}]}))
        try: clipper.load_config(p); assert False
        except SystemExit: pass

def test_vertical_ffmpeg():
    with tempfile.TemporaryDirectory() as d:
        src, dst = Path(d) / "in.mp4", Path(d) / "out.mp4"
        subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=2",
                        "-f", "lavfi", "-i", "sine=duration=2", "-shortest", str(src)], check=True, capture_output=True)
        subprocess.run(clipper.vertical_cmd(src, dst), check=True, capture_output=True)
        size = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                               "stream=width,height", "-of", "csv=p=0", str(dst)],
                              capture_output=True, text=True).stdout.strip()
        assert size == "1080,1920"
