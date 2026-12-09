// Replace one single-line quiz item by its 1-based position inside the quiz array.
// Usage: node tools/edit_quiz.mjs <file> <n> <replacementFile>
import fs from 'node:fs';

const [file, nRaw, replFile] = process.argv.slice(2);
const n = Number(nRaw);
const src = fs.readFileSync(file, 'utf8');
const repl = fs.readFileSync(replFile, 'utf8').trimEnd();

const start = src.indexOf('  quiz: [');
const end = src.indexOf('\n  ],', start);
if (start < 0 || end < 0) {
  console.error(`${file}: quiz array not found`);
  process.exit(1);
}
const head = src.slice(0, start);
const body = src.slice(start, end).split('\n');
const items = [];
body.forEach((line, i) => {
  if (/^    \{ s: /.test(line)) items.push(i);
});
if (items.length < n) {
  console.error(`${file}: quiz has ${items.length} items, wanted #${n}`);
  process.exit(1);
}
const lineNo = items[n - 1];
if (!/^    \{ s: .*\},?$/.test(body[lineNo])) {
  console.error(`${file}: quiz #${n} is not a single-line object: ${body[lineNo].slice(0, 60)}`);
  process.exit(1);
}
const hadComma = body[lineNo].endsWith(',');
body[lineNo] = `    ${repl}${hadComma ? ',' : ''}`;
const out = head + body.join('\n') + src.slice(end);
fs.writeFileSync(file, out);
console.log(`${file}: quiz #${n} replaced`);
