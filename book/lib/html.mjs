// Small HTML helpers: furigana markup, escaping, block rendering.
const KANJI = "\\u4E00-\\u9FFF\\u3005\\u3006\\u30F6";

export const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 学校[がっこう] → <span class="rb"><span class="rt">がっこう</span><span class="base">学校</span></span> */
export function jp(text = "") {
  if (text == null) return "";
  const re = new RegExp(`([${KANJI}]+)\\[([^\\]]+)\\]`, "g");
  let out = "";
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    out += `<span class="rb"><span class="rt">${esc(m[2])}</span><span class="base">${esc(m[1])}</span></span>`;
    last = m.index + m[0].length;
  }
  out += esc(text.slice(last));
  return out;
}

/** Like jp(), but leaves existing HTML tags alone: used for raw block markup. */
export function rubyHtml(html = "") {
  const re = new RegExp(`([${KANJI}]+)\\[([^\\]]+)\\]`, "g");
  return String(html).replace(
    re,
    (_, base, read) =>
      `<span class="rb"><span class="rt">${esc(read)}</span><span class="base">${esc(base)}</span></span>`
  );
}

/** Plain Japanese with kana only (no ruby needed). */
export const jpRaw = (text = "") => esc(text);

export function kanjiLeft(text = "") {
  const re = new RegExp(`[${KANJI}]`, "g");
  return (String(text).match(re) || []).length;
}

export const bnNum = (n) =>
  String(n).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[+d]);

export function kataToHira(s = "") {
  return s.replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export function quizBlock(items, startNo = 1) {
  return items
    .map((q, i) => {
      const opts = q.o
        .map((o, j) => `<span><span class="mk">${["①", "②", "③", "④"][j]}</span>${jp(o)}</span>`)
        .join("");
      return `<div class="qitem"><div class="qhead"><span class="qno">${bnNum(startNo + i)}</span><div class="qstem">${q.s.includes("[") ? `<span class="jp">${jp(q.s)}</span>` : jp(q.s)}</div></div><div class="qopts">${opts}</div></div>`;
    })
    .join("");
}

export function vocabTable(rows) {
  const POS = { n: "বিশেষ্য", v: "ক্রিয়া", i: "বিশেষণ (i)", na: "বিশেষণ (na)", adv: "ক্রিয়াবিশেষণ", exp: "ভাবপ্রকাশ", c: "সংযোজক" };
  const body = rows
    .map(
      ([w, r, bn, pos]) =>
        `<tr><td class="word">${w}</td><td><span class="read">${r}</span><span class="pos">${POS[pos] || pos || ""}</span></td><td>${bn}</td></tr>`
    )
    .join("");
  return `<table class="vocab"><thead><tr><th style="width:34%">শব্দ (কাঞ্জি/কানা)</th><th style="width:26%">পাঠ (読み) ও পদ</th><th style="width:40%">অর্থ</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function sechead(num, ttl, sub = "") {
  return `<div class="sechead"><span class="num">${bnNum(num)}</span><span class="ttl">${ttl}</span>${sub ? `<span class="sub">${sub}</span>` : ""}</div>`;
}
