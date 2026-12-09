// Cut one grammar entry by id, or append entries before the grammar array closes.
// Usage: node tools/edit_grammar.mjs cut <file> <id>
//        node tools/edit_grammar.mjs add <file> <entriesFile>
import fs from 'node:fs';

const [mode, file, arg, file2] = process.argv.slice(2);
const src = fs.readFileSync(file, 'utf8');

if (mode === 'cut') {
  const needle = `      id: "${arg}",`;
  const hits = src.split(needle).length - 1;
  if (hits !== 1) {
    console.error(`${file}: id ${arg} occurs ${hits} times`);
    process.exit(1);
  }
  const at = src.indexOf(needle);
  const start = src.lastIndexOf('    {', at);
  const close = src.indexOf('    },', at);
  if (start < 0 || close < 0) {
    console.error(`${file}: could not find entry bounds for ${arg}`);
    process.exit(1);
  }
  const out = src.slice(0, start) + src.slice(close + '    },\n'.length);
  fs.writeFileSync(file, out);
  console.log(`${file}: cut ${arg}`);
} else if (mode === 'add') {
  const block = fs.readFileSync(arg, 'utf8').replace(/\n*$/, '\n');
  const marker = '  grammar: [';
  const gStart = src.indexOf(marker);
  if (gStart < 0) {
    console.error(`${file}: no grammar array`);
    process.exit(1);
  }
  const close = src.indexOf('\n  ],', gStart);
  if (close < 0) {
    console.error(`${file}: grammar array does not close`);
    process.exit(1);
  }
  const out = src.slice(0, close + 1) + block + src.slice(close + 1);
  fs.writeFileSync(file, out);
  console.log(`${file}: added ${block.split('\n').filter(Boolean).length} lines`);
} else if (mode === 'replace') {
  const idNeedle = `      id: "${arg}",`;
  const pNeedle = `      p: "${arg}",`;
  const pick = [idNeedle, pNeedle].find((n) => src.split(n).length - 1 === 1);
  if (!pick) {
    console.error(`${file}: no unique entry for ${arg} (id ${src.split(idNeedle).length - 1}, p ${src.split(pNeedle).length - 1})`);
    process.exit(1);
  }
  const at = src.indexOf(pick);
  const start = src.lastIndexOf('    {', at);
  const close = src.indexOf('    },', at);
  if (start < 0 || close < 0) {
    console.error(`${file}: could not find entry bounds for ${arg}`);
    process.exit(1);
  }
  const block = fs.readFileSync(file2, 'utf8').replace(/\n*$/, '\n');
  const out = src.slice(0, start) + block + src.slice(close + '    },\n'.length);
  fs.writeFileSync(file, out);
  console.log(`${file}: replaced ${arg} with ${block.split('\n').filter(Boolean).length} lines`);
} else {
  console.error('usage: node tools/edit_grammar.mjs cut|add|replace <file> <id|entriesFile> [entriesFile]');
  process.exit(2);
}
