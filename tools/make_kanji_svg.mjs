// Extract minimal, printable stroke-order SVGs from a KanjiVG checkout.
// Usage: node tools/make_kanji_svg.mjs <kanjivgDir> <outDir> <kanji...|--file list.txt>
import fs from 'node:fs';
import path from 'node:path';

const [srcDir, outDir, ...rest] = process.argv.slice(2);
let chars = rest;
if (rest[0] === '--file') {
  chars = fs.readFileSync(rest[1], 'utf8').split(/\s+/).filter(Boolean);
}
chars = [...new Set(chars.join(''))];

const hex = (ch) => '0' + ch.codePointAt(0).toString(16).padStart(4, '0');
fs.mkdirSync(outDir, { recursive: true });

const counts = {};
let missing = [];
for (const ch of chars) {
  const file = path.join(srcDir, `${hex(ch)}.svg`);
  if (!fs.existsSync(file)) { missing.push(ch); continue; }
  const raw = fs.readFileSync(file, 'utf8');
  const paths = [...raw.matchAll(/<path[^>]*\sd="([^"]+)"[^>]*\/>/g)].map((m) => m[1]);
  const nums = [...raw.matchAll(/<text[^>]*transform="matrix\(1 0 0 1 ([\d.]+) ([\d.]+)\)"[^>]*>(\d+)<\/text>/g)]
    .map((m) => ({ x: +m[1], y: +m[2], n: +m[3] }));
  if (!paths.length) { missing.push(ch); continue; }
  counts[ch] = paths.length;
  const body = paths.map((d) => `<path d="${d}"/>`).join('');
  const numbers = nums
    .map((p) => `<text x="${p.x + 1.2}" y="${p.y - 0.6}">${p.n}</text>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 109 109"><rect x="2.5" y="2.5" width="104" height="104" rx="3" fill="none" stroke="#c9cfdd" stroke-width="1"/><line x1="56.5" y1="2.5" x2="56.5" y2="106.5" stroke="#dfe3ec" stroke-width="0.6" stroke-dasharray="3 3"/><line x1="2.5" y1="54.5" x2="106.5" y2="54.5" stroke="#dfe3ec" stroke-width="0.6" stroke-dasharray="3 3"/><g fill="none" stroke="#22346b" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${body}</g><g font-size="8.5" font-family="sans-serif" fill="#b83a4b">${numbers}</g></svg>`;
  fs.writeFileSync(path.join(outDir, `${ch}.svg`), svg);
}
fs.writeFileSync(path.join(outDir, 'stroke-count.json'), JSON.stringify(counts, null, 0));
console.log(JSON.stringify({ written: Object.keys(counts).length, missing, sample: Object.entries(counts).slice(0, 5) }));
