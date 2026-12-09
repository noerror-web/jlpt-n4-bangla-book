import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { jp, kanjiLeft, rubyHtml, annotate, stemHtml, ALWAYS } from "../book/lib/html.mjs";
import { N5_KANJI, N4_KANJI, knownKanji } from "../book/data/n4kanji.js";

const RB = /<span class="rb"><span class="rt">([^<]*)<\/span><span class="base">([^<]*)<\/span><\/span>/g;
const groups = (html) => [...html.matchAll(RB)].map((m) => [m[1], m[2]]);
const plain = (html) => html.replace(RB, "$2");

test("kanji reading becomes a ruby group", () => {
  assert.deepEqual(groups(jp("学校[がっこう]へ行[い]きます。", ALWAYS)), [
    ["がっこう", "学校"],
    ["い", "行"],
  ]);
  assert.ok(!jp("学校[がっこう]", ALWAYS).includes("["));
});

test("a number and its counter form one ruby group", () => {
  assert.deepEqual(groups(jp("1日[いちにち]50円[ごじゅうえん]です。", ALWAYS)), [
    ["いちにち", "1日"],
    ["ごじゅうえん", "50円"],
  ]);
});

test("N5 set is the canonical 103 and known(d) only grows", () => {
  assert.equal(new Set(N5_KANJI).size, 103);
  assert.ok(N4_KANJI.length === 180);
  const k1 = knownKanji(1);
  const k50 = knownKanji(50);
  for (const c of k1) assert.ok(k50.has(c), `known(50) lost ${c}`);
  assert.equal(k1.size, 103 + 4);
});

test("progressive: known kanji print plain, unlearned kanji keep ruby", () => {
  assert.deepEqual(groups(jp("学校[がっこう]は駅[えき]の近[ちか]くです。", knownKanji(1))), [
    ["ちか", "近"],
  ]);
  // 値 is taught late in the book, 段 is not an N4 character at all.
  // 高 is N5 (plain); 値 is taught late and 段 never, so 値段 keeps its reading.
  assert.deepEqual(groups(jp("値段[ねだん]が高[たか]いです。", knownKanji(50))), [["ねだん", "値段"]]);
});

test("bare kanji words are annotated from the book's own word list", () => {
  assert.equal(annotate("この店は使えません"), "この店[みせ]は使[つか]えません");
  assert.deepEqual(groups(jp("この店は使えません", knownKanji(1))), [["つか", "使"]]);
});

test("a word quoted for its reading never gets furigana", () => {
  const html = stemHtml("「値段」の読み方はどれですか。", knownKanji(1));
  assert.ok(html.startsWith("「値段」の"), html);
  assert.deepEqual(groups(html).map((g) => g[1]), ["方"]);
  assert.equal(plain(html), "「値段」の読み方はどれですか。");
});

test("plain text and ruby parts are escaped, markup is not left visible", () => {
  assert.equal(jp("a<b>&", ALWAYS), "a&lt;b&gt;&amp;");
  assert.deepEqual(groups(jp("何時[なん<じ>]", ALWAYS)), [["なん&lt;じ&gt;", "何時"]]);
  assert.ok(rubyHtml("<b>辛[から]い</b>", ALWAYS).startsWith("<b>"));
});

test("kanjiLeft counts kanji only, never digits", () => {
  assert.equal(kanjiLeft("50円"), 1);
  assert.equal(kanjiLeft("17時と25日"), 2);
});

test("built book has no unparsed markup and no reading leaks", () => {
  const p = "book/out/book.html";
  if (!fs.existsSync(p)) return;
  const html = fs.readFileSync(p, "utf8");
  const leaks = html.match(/[0-9０-９,，\u4e00-\u9fff々]+\[[ぁ-ゖァ-ヶー]+\]/g) || [];
  assert.deepEqual([...new Set(leaks)], []);
  const readingStems = [...html.matchAll(/「([^」]{0,20})」の(?:正しい)?読み方/g)];
  assert.deepEqual(readingStems.filter((m) => m[1].includes('class="rb"')).map((m) => m[0]), []);
  for (const [rt, base] of groups(html)) {
    if (!/^[0-9０-９]/.test(base)) continue;
    const digits = (base.match(/[0-9０-９]/g) || []).length;
    assert.ok(rt.length >= digits, `${base} reading ${rt} is shorter than its digits`);
  }
});
