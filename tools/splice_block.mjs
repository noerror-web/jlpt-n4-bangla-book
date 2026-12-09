// Replace one marked block of a data file, leaving every other byte untouched.
// Usage: node tools/splice_block.mjs <file> <startMarker> <endMarker> <replacementFile>
//   startMarker must occur exactly once; the block runs from it up to (not
//   including) the first occurrence of endMarker after it.
import fs from 'node:fs';

const [file, startMarker, endMarker, replFile] = process.argv.slice(2);
if (!file || !startMarker || !endMarker || !replFile) {
  console.error('usage: node tools/splice_block.mjs <file> <start> <end> <replacement>');
  process.exit(2);
}
const src = fs.readFileSync(file, 'utf8');
const repl = fs.readFileSync(replFile, 'utf8');

const count = src.split(startMarker).length - 1;
if (count !== 1) {
  console.error(`${file}: start marker occurs ${count} times: ${JSON.stringify(startMarker)}`);
  process.exit(1);
}
const s = src.indexOf(startMarker);
const e = src.indexOf(endMarker, s);
if (e < 0) {
  console.error(`${file}: end marker not found after start: ${JSON.stringify(endMarker)}`);
  process.exit(1);
}
const out = src.slice(0, s) + repl + src.slice(e);
if (out === src) {
  console.error(`${file}: replacement produced no change`);
  process.exit(1);
}
fs.writeFileSync(file, out);
const lines = (t) => t.split('\n').length;
console.log(`${file}: ${lines(src)} -> ${lines(out)} lines`);
