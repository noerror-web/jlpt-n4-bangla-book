// Diagram blocks for the grammar chapters — pure HTML + CSS (no SVG, no text in graphics).
// Bangla shaping is done by the layout engine, which keeps every matra intact in print.

const px = (n) => `${n}%`;

/* 1. 〜ている / 〜てある / 〜ておく — three rows on a past→future track */
export function timelineTeiru() {
  const row = (name, segs, note) => `
  <tr>
    <td class="tl-name">${name}</td>
    <td class="tl-track">${segs}</td>
    <td class="tl-note">${note}</td>
  </tr>`;
  const empty = (w) => `<span class="tl-line" style="width:${px(w)}"></span>`;
  const solid = (w, cls) => `<span class="tl-bar ${cls}" style="width:${px(w)}"></span>`;
  const dot = (cls) => `<span class="tl-dot ${cls}"></span>`;
  const dash = (w, cls) => `<span class="tl-dash ${cls}" style="width:${px(w)}"></span>`;

  return `<div class="figtl">
  <table class="figtl-tbl"><tbody>
  ${row("〜ている", empty(54) + solid(20, "now") + empty(26), "এখন — কাজ চলছে")}
  ${row("〜てある", empty(22) + solid(40, "done") + dot("done") + empty(30), "কাজ শেষ; ফল এখনো টিকে আছে")}
  ${row("〜ておく", empty(54) + dot("prep") + dash(18, "prep") + empty(26), "এখনই প্রস্তুতি → ভবিষ্যতের সুবিধা")}
  </tbody></table>
  <div class="figtl-scale"><span>অতীত</span><span>ভবিষ্যৎ</span></div>
</div>`;
}

/* 2. あげる / くれる / もらう — who gives to whom */
export function givingReceiving() {
  return `<table class="figgr">
  <tr>
    <td class="box giver"><b>私</b><span>আমি · দাতা</span></td>
    <td class="flow"><span class="flow-lab up">あげる — আমি (তাকে) দিই</span><span class="arw">→</span></td>
    <td class="box taker"><b>友達</b><span>বন্ধু · গ্রহীতা</span></td>
  </tr>
  <tr>
    <td class="box taker"><b>私</b><span>আমি · গ্রহীতা</span></td>
    <td class="flow"><span class="flow-lab down">くれる — সে (আমাকে) দেয়</span><span class="arw rev">←</span></td>
    <td class="box giver"><b>友達</b><span>বন্ধু · দাতা</span></td>
  </tr>
  <tr>
    <td class="box taker"><b>私</b><span>আমি · গ্রহীতা</span></td>
    <td class="flow"><span class="flow-lab down gold">もらう — আমি (তার কাছ থেকে) পাই</span><span class="arw rev gold">←</span></td>
    <td class="box giver"><b>友達</b><span>বন্ধু · দাতা</span></td>
  </tr>
</table>`;
}

/* 3. casual → polite → respectful verb chart */
export function politeChart() {
  const rows = [
    ["行く", "行きます", "いらっしゃる"],
    ["食べる", "食べます", "召し上がる"],
    ["言う", "言います", "おっしゃる"],
    ["見る", "見ます", "ご覧になる"],
    ["する", "します", "なさる"],
    ["いる", "います", "いらっしゃる"],
  ];
  return `<table class="figpol">
  <thead><tr><th>普通形 (casual)</th><th>丁寧形 (polite)</th><th>尊敬語 (respectful)</th></tr></thead>
  <tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="hi">${r[2]}</td></tr>`).join("")}</tbody>
</table>
<div class="fignote">নিয়ম: 尊敬語 = お + ます形 stem + になる (উপরের তালিকায় ব্যতিক্রমগুলো)</div>`;
}

/* 4. exam structure strip (front matter) */
export function examStructure() {
  const card = (cls, title, minutes, qs) => `
  <td class="excard ${cls}">
    <div class="ex-t">${title}</div>
    <div class="ex-n">${minutes}</div>
    <div class="ex-m">মিনিট · ${qs} প্রশ্ন</div>
  </td>`;
  return `<table class="figexam"><tr>
  ${card("k1", "কাঞ্জি ও শব্দ", "৩০", "৩৫")}
  ${card("k2", "ব্যাকরণ ও পাঠ", "৬০", "৩৮")}
  ${card("k3", "শ্রবণ", "৩৫", "২৮")}
</tr></table>
<div class="fignote">মোট ১২৫ মিনিট · ১৮০ নম্বর · পাস: মোট ৯০+ এবং প্রতিটি অংশে ১৯+</div>`;
}

/* 5. permission / obligation / request */
export function permissionChart() {
  const card = (cls, pat, label, body, ex, tail) => `
  <td class="permcard ${cls}">
    <div class="perm-pat">${pat}</div>
    <div class="perm-lab">${label}</div>
    <div class="perm-body">${body}</div>
    <div class="perm-ex">${ex}</div>
    <div class="perm-tail">${tail}</div>
  </td>`;
  return `<table class="figperm"><tr>
  ${card("ok", "〜てもいい", "অনুমতি (ভদ্র)", "করলেও চলবে", "撮ってもいいですか", "→ はい、どうぞ")}
  ${card("free", "〜なくてもかまわない", "ছাড়", "না করলেও চলবে", "覚えなくてもかまいません", "→ 義務なし")}
  ${card("ask", "〜させてください", "অনুমতি প্রার্থনা", "আমাকে করতে দিন", "私にやらせてください", "→ 使役形")}
</tr></table>`;
}

export const figures = {
  "timeline-teiru": timelineTeiru,
  "giving-receiving": givingReceiving,
  "polite-chart": politeChart,
  "exam-structure": examStructure,
  "permission-chart": permissionChart,
};
