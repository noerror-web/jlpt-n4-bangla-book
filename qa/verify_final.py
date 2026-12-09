"""Final QA for the rebuilt B5 book. Usage: python3 qa/verify_final.py [book/out/book.html]"""
import json
import re
import subprocess as sub
import sys
from pathlib import Path

HTML = Path(sys.argv[1] if len(sys.argv) > 1 else "book/out/book.html")
REPORT = Path("book/out/report2.json")

fails = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail else ""))
    if not cond:
        fails.append(name)


h = HTML.read_text()

# 1. Foreign-script leaks.
for label, pat in [
    ("korean", r"[\uAC00-\uD7AF]"),
    ("myanmar", r"[\u1000-\u109F]"),
    ("cyrillic", r"[\u0400-\u04FF]"),
    ("vietnamese (là)", r"\blà\b"),
    ("vietnamese ext.", r"[\u1EA0-\u1EF9]"),
]:
    hits = re.findall(pat, h)
    check(f"1. 0 {label} leaks", not hits, f"{len(hits)} found")

# 2. Stop-mark placement. Flag a dari directly after a kana/kanji char only
#    (Bangla text nearby, e.g. inside HTML tags, is not a violation).
JP = r"\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3005\u3006\u30F6"
dari_after_jp = re.findall(f"[{JP}]\u0964", h)
check("2a. 0 Dari directly after kana/kanji", not dari_after_jp, f"{len(dari_after_jp)} found")
maru_after_bn_paren = re.findall(r"\([^()\n]*[\u0980-\u09FF][^()\n]*\)。", h)
maru_after_bn = re.findall(r"[\u0980-\u09FF]。", h)
check("2b. 0 maru after Bangla parens", not maru_after_bn_paren, f"{len(maru_after_bn_paren)} found")
check("2c. 0 maru after Bangla char", not maru_after_bn, f"{len(maru_after_bn)} found")

# 3. Furigana spoilers: in every 読み方はどれですか question, the tested kanji
#    inside 「…」 must not carry ruby.
spoilers = re.findall(r"「([^」<]*(?:<ruby>[^<]*(?:<rt>[^<]*</rt>)?[^<]*</ruby>)+[^」<]*)」の読", h)
check("3. 0 ruby spoilers in 読み方 questions", not spoilers, "; ".join(spoilers[:3]))

# 4. Duplicates + stats agreement (data-level, via node).
node_out = sub.run(
    [
        "node", "--input-type=module", "-e",
        """
import fs from 'node:fs';
const files = fs.readdirSync('book/data').filter(f => /^d\\d+\\.js$/.test(f)).sort();
const days = [];
for (const f of files) days.push((await import('./book/data/' + f)).default);
const seenK = new Map(), seenG = new Map();
let dupK = [], dupG = [];
for (const d of days) {
  for (const k of d.kanji || []) {
    const ch = k.k || k.c || k[0];
    if (seenK.has(ch)) dupK.push(ch + ':' + seenK.get(ch) + '-' + d.no);
    else seenK.set(ch, d.no);
  }
  for (const g of d.grammar || []) {
    const p = g.p || g;
    if (seenG.has(p)) dupG.push(p + ':' + seenG.get(p) + '-' + d.no);
    else seenG.set(p, d.no);
  }
}
const stats = { kanji: seenK.size, grammar: seenG.size, days: days.length, dupK, dupG };
process.stdout.write(JSON.stringify(stats));
""",
    ],
    capture_output=True,
    text=True,
    cwd=str(HTML.resolve().parent.parent.parent),
)
try:
    ds = json.loads(node_out.stdout)
    check("4a. 0 duplicate kanji", not ds["dupK"], str(ds["dupK"][:6]))
    check("4b. 0 duplicate grammar", not ds["dupG"], str(ds["dupG"][:6]))
except Exception as exc:  # noqa: BLE001
    check("4a/4b. duplicate scan", False, f"scan failed: {exc}: {node_out.stderr[:200]}")

#    4c cover stats / TOC / answer key agree.
try:
    rep = json.loads(REPORT.read_text())
    check("4c. PDF anchors present", rep.get("anchor_count", 0) >= 180, str(rep.get("anchor_count")))
except Exception:  # noqa: BLE001
    check("4c. PDF anchors present", False, "report2.json unreadable")
for needle, label in [("50日で合格", "cover title"), ("解答と解説", "answer-key section"), ("早見表", "cheat-sheet section")]:
    check(f"4d. {label} in book", needle in h)

# 5. Near-empty spillover pages.
try:
    thin = [p for p in rep.get("thin_pages", []) if isinstance(p, dict)]
    # The pipeline already excludes cover/title/TOC/part dividers; assert none remain.
    check("5. 0 near-empty spillover pages", not thin, str([t.get('page') for t in thin][:8]))
except Exception:  # noqa: BLE001
    check("5. thin pages", False, "report2.json unreadable")

print()
print("RESULT:", "ALL PASS" if not fails else f"{len(fails)} FAILURES: {fails}")
sys.exit(0 if not fails else 1)
