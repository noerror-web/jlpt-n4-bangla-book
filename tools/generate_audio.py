#!/usr/bin/env python3
"""Render the Day 48 and Day 50 listening scripts to MP3 with edge-tts.

Voices: ja-JP-NanamiNeural for 女 lines, ja-JP-KeitaNeural for 男 lines.
Output: audio/day48-scriptN.mp3 and audio/day50-scriptNN.mp3 (one file per
script, lines joined in order). Scripts come from the book sources through a
small Node dump so the audio can never drift from the printed text.

    python3 tools/generate_audio.py [--out audio] [--only day48|day50] [--force]
"""

from __future__ import annotations

import argparse
import asyncio
import html
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOICE = {"女": "ja-JP-NanamiNeural", "男": "ja-JP-KeitaNeural"}
FALLBACK_VOICE = "ja-JP-NanamiNeural"

DUMP_JS = """
import { LISTENING_SCRIPTS } from './book/data/expand-mock.js';
import d48 from './book/data/d48.js';
const traps = d48.blocks.filter((b) => b.t === 'trap').map((b) => ({ title: b.title, html: b.html }));
process.stdout.write(JSON.stringify({ d48: traps, d50: LISTENING_SCRIPTS }));
"""

TAG_RE = re.compile(r"<[^>]+>")
RUBY_RE = re.compile(r"\[([^\]]*)\]")


def strip_markup(text: str) -> str:
    """Drop HTML tags and furigana brackets; the base text is what TTS reads."""
    text = html.unescape(TAG_RE.sub("", text.replace("<br>", "\n")))
    return RUBY_RE.sub("", text).strip()


def d48_lines(raw_html: str) -> list[tuple[str, str]]:
    body = raw_html.split("</p>")[0]
    out = []
    for chunk in body.split("<br>"):
        line = strip_markup(chunk)
        if not line:
            continue
        speaker, sep, text = line.partition("：")
        if not sep:
            speaker, text = "", line
        out.append((speaker, text))
    return out


def load_scripts() -> list[dict]:
    raw = subprocess.run(
        ["node", "--input-type=module", "-e", DUMP_JS],
        cwd=ROOT, check=True, capture_output=True, text=True,
    ).stdout
    data = json.loads(raw)
    scripts = []
    for i, s in enumerate(data["d48"], start=1):
        scripts.append({"file": f"day48-script{i}.mp3", "title": s["title"],
                        "lines": d48_lines(s["html"])})
    for i, s in enumerate(data["d50"], start=1):
        scripts.append({"file": f"day50-script{i:02d}.mp3", "title": s["title"],
                        "lines": [(sp, strip_markup(t)) for sp, t in s["lines"]]})
    return scripts


def id3_len(data: bytes) -> int:
    """Length of a leading ID3v2 tag, so segments concatenate as clean frames."""
    if len(data) > 10 and data[:3] == b"ID3":
        size = ((data[6] & 0x7F) << 21) | ((data[7] & 0x7F) << 14) | ((data[8] & 0x7F) << 7) | (data[9] & 0x7F)
        return 10 + size
    return 0


def frames(data: bytes) -> bytes:
    return data[id3_len(data):]


async def synth(text: str, voice: str, dest: Path) -> None:
    import edge_tts

    proxy = os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY") or None
    await edge_tts.Communicate(text, voice, proxy=proxy).save(str(dest))


def build(script: dict, tmp: Path, out: Path) -> dict:
    parts = []
    for n, (speaker, text) in enumerate(script["lines"], start=1):
        if not text:
            continue
        voice = VOICE.get(speaker, FALLBACK_VOICE)
        seg = tmp / f"{out.stem}-{n}.mp3"
        asyncio.run(synth(text, voice, seg))
        data = frames(seg.read_bytes())
        seg.unlink(missing_ok=True)
        if not data or data[0] != 0xFF or (data[1] & 0xE0) != 0xE0:
            raise RuntimeError(f"{out.name}: segment {n} is not an MP3 stream")
        parts.append(data)
    audio = b"".join(parts)
    out.write_bytes(audio)
    # 24 kHz mono 48 kbps MPEG-1 layer III: 1152 samples/frame.
    seconds = round(len(audio) * 8 / 48_000, 1)
    return {"file": out.name, "title": script["title"], "bytes": len(audio),
            "seconds": seconds, "lines": len(parts)}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="audio", help="output directory (default: audio)")
    ap.add_argument("--only", choices=["day48", "day50"], help="render just one day")
    ap.add_argument("--force", action="store_true", help="re-render files that already exist")
    args = ap.parse_args()

    out_dir = ROOT / args.out
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp = out_dir / ".tmp"
    tmp.mkdir(exist_ok=True)

    todo = [s for s in load_scripts() if not args.only or s["file"].startswith(args.only)]
    report, skipped = [], []
    for script in todo:
        dest = out_dir / script["file"]
        if dest.exists() and dest.stat().st_size > 0 and not args.force:
            skipped.append(script["file"])
            continue
        info = build(script, tmp, dest)
        report.append(info)
        print(f"{info['file']}  {info['bytes'] / 1024:6.1f} KB  {info['seconds']:5.1f}s  "
              f"{info['lines']} lines  {info['title']}", flush=True)
    tmp.rmdir()

    if not report and skipped:
        print(f"all {len(skipped)} files already present (use --force to re-render)")
    print(json.dumps({"rendered": len(report), "skipped": len(skipped), "dir": args.out},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
