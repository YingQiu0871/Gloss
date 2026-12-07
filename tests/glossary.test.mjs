import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanEntry,
  findTerms,
  fuzzySyllable,
  pinyinOf,
  glossaryInstructions,
  mergeTermList,
  parseTermList,
  soundKey,
  splitByTerms,
  termKey,
} from "../src/lib/glossary.mjs";

const entries = [
  { id: "k", term: "Kubernetes", aliases: ["K8s"], translation: "Kubernetes", definition: "容器编排平台" },
  { id: "s", term: "Salesforce", translation: "Salesforce" },
  { id: "c", term: "service credit", translation: "服务费抵扣额" },
  { id: "e", term: "Enterprise plan", aliases: ["Enterprise"], translation: "企业版套餐" },
  { id: "z", term: "可用性承诺", translation: "uptime commitment" },
  { id: "h", term: "Hélios", translation: "Hélios" },
];
const terms = (text) =>
  findTerms(text, entries).map((m) => [text.slice(m.start, m.end), m.entry.id, m.exact]);

test("exact mentions ignore case, accents and spacing", () => {
  assert.deepEqual(terms("We run kubernetes and SALES FORCE."), [
    ["kubernetes", "k", true],
    ["SALES FORCE", "s", true],
  ]);
  assert.deepEqual(terms("Two service-credits? No, one service credit."), [
    ["service-credits", "c", true],
    ["service credit", "c", true],
  ]);
  assert.deepEqual(terms("Le projet Helios avance"), [["Helios", "h", true]]);
  assert.deepEqual(terms("我们的可用性承诺是 99.9%"), [["可用性承诺", "z", true]]);
  assert.deepEqual(terms("on the Enterprise plan"), [["Enterprise plan", "e", true]]);
});

test("misrecognized terms are found by sound", () => {
  assert.equal(soundKey("Kubernetes"), soundKey("cuber netties"));
  assert.deepEqual(terms("we deploy on cuber netties clusters"), [
    ["cuber netties", "k", false],
  ]);
  assert.deepEqual(terms("sync it with sails force"), [["sails force", "s", false]]);
});

test("ordinary words are left alone", () => {
  assert.deepEqual(terms("We need a credit card and some service."), []);
  assert.deepEqual(terms("The case is closed."), []);
  assert.deepEqual(findTerms("anything", []), []);
});

test("text splits around matches for highlighting", () => {
  const text = "Use Salesforce now";
  const parts = splitByTerms(text, findTerms(text, entries));
  assert.deepEqual(
    parts.map((p) => [p.text, "match" in p]),
    [
      ["Use ", false],
      ["Salesforce", true],
      [" now", false],
    ],
  );
});

test("translation instructions list only the terms heard, and the user's names", () => {
  const extra = glossaryInstructions(
    "Kaiyuan, are service credits covered on cuber netties?",
    entries,
    ["Kaiyuan"],
  );
  assert.match(extra, /"service credit" → "服务费抵扣额"/);
  assert.match(extra, /\(heard as "cuber netties"\) "Kubernetes"/);
  assert.match(extra, /"Kaiyuan": copy these names exactly as written/);
  assert.doesNotMatch(extra, /Salesforce/);
  assert.equal(glossaryInstructions("Nothing here.", entries, ["Kaiyuan"]), "");
});

test("entries are cleaned and keyed", () => {
  assert.deepEqual(
    cleanEntry({ term: "  Service  credit ", aliases: ["SC", "SC", "x", 1], translation: "服务费抵扣额" }),
    { term: "Service credit", aliases: ["SC"], translation: "服务费抵扣额", definition: "" },
  );
  assert.equal(cleanEntry({ term: "x" }), null);
  assert.equal(termKey("Sales-Force"), termKey("salesforce"));
});

// --- Chinese terms by pinyin ---

const zh = [
  { id: "hm", term: "鸿蒙", translation: "HarmonyOS" },
  { id: "fs", term: "飞书", translation: "Lark" },
  { id: "kb", term: "知识库", translation: "knowledge base" },
  { id: "ib", term: "银行间市场", translation: "interbank market" },
];
const zhTerms = (text) => findTerms(text, zh).map((m) => [text.slice(m.start, m.end), m.entry.id, m.exact]);

test("Chinese terms written with same-sounding characters are found", () => {
  assert.deepEqual(zhTerms("我们的应用已经适配了红蒙系统"), [["红蒙", "hm", false]]);
  assert.deepEqual(zhTerms("鸿蒙生态"), [["鸿蒙", "hm", true]], "the exact term is exact");
  assert.deepEqual(zhTerms("用非书沟通"), [["非书", "fs", false]]);
  // Any reading of a character counts: 行 is also háng.
  assert.deepEqual(zhTerms("银航间市场的利率"), [["银航间市场", "ib", false]]);
});

test("Longer Chinese terms tolerate zh/z, ch/c, sh/s, n/l and -ng/-n", () => {
  assert.equal(fuzzySyllable("zhi"), "zi");
  assert.equal(fuzzySyllable("shang"), "san");
  assert.equal(fuzzySyllable("nong"), "long");
  assert.equal(fuzzySyllable("qing"), "qin");
  assert.equal(fuzzySyllable("ng"), "ng");
  assert.deepEqual(zhTerms("在姿势库里查一下"), [["姿势库", "kb", false]]);
  assert.deepEqual(zhTerms("知识酷"), [["知识酷", "kb", false]]);
});

test("Ordinary Chinese words are left alone", () => {
  // Two-character terms need the same syllables: shu is not su.
  assert.deepEqual(zhTerms("行业飞速发展"), []);
  // At least one character must be right.
  assert.deepEqual(zhTerms("宏盟和支持库"), []);
  assert.deepEqual(zhTerms("hello 世界"), []);
});

test("Every character of the general standard table has a reading", () => {
  assert.deepEqual(pinyinOf("行").exact.sort(), ["hang", "heng", "xing"]);
  assert.deepEqual(pinyinOf("绿").exact.sort(), ["lu", "lv"]);
  assert.equal(pinyinOf("a"), undefined);
  assert.equal(pinyinOf("鸿").exact[0], "hong");
});

const rows = (text) => parseTermList(text).map((e) => [e.term, e.translation, e.definition]);

test("term lists: each line shape", () => {
  assert.deepEqual(rows("mitochondria"), [["mitochondria", "", ""]]);
  assert.deepEqual(rows("cell = 细胞\nDNA ＝ 脱氧核糖核酸\nRNA → 核糖核酸\nATP -> 三磷酸腺苷"), [
    ["cell", "细胞", ""], ["DNA", "脱氧核糖核酸", ""], ["RNA", "核糖核酸", ""], ["ATP", "三磷酸腺苷", ""],
  ]);
  assert.deepEqual(rows("enzyme\t酶\tspeeds up reactions"), [["enzyme", "酶", "speeds up reactions"]]);
  assert.deepEqual(rows('"a, b",c,d\nplain,译法'), [["a, b", "c", "d"], ["plain", "译法", ""]]);
  assert.deepEqual(rows('"say ""hi""",x'), [['say "hi"', "x", ""]]);
  assert.deepEqual(rows("| term | 译法 | 释义 |\n|---|:--:|---|\n| ribosome | 核糖体 | makes protein |"), [
    ["ribosome", "核糖体", "makes protein"],
  ]);
  // Tab wins over "=", "=" over a comma; the full-width comma is not a separator.
  assert.deepEqual(rows("a=b\tc,d"), [["a=b", "c,d", ""]]);
  assert.deepEqual(rows("xx = y, z"), [["xx", "y, z", ""]]);
  assert.deepEqual(rows("你好，世界"), [["你好，世界", "", ""]]);
});

test("term lists: bullets, comments, headers, BOM, duplicates", () => {
  assert.deepEqual(
    rows("\uFEFFterm,translation\n# Biology\n\n- cell = 细胞\n* gene\n• protein\n1. enzyme\n2) lipid\nCell,重复\n x"),
    [["cell", "细胞", ""], ["gene", "", ""], ["protein", "", ""], ["enzyme", "", ""], ["lipid", "", ""]],
  );
  assert.deepEqual(rows("术语,译法\n光合作用,photosynthesis"), [["光合作用", "photosynthesis", ""]]);
  assert.deepEqual(rows("Term\tTranslation\nfoo\tbar"), [["foo", "bar", ""]]);
  assert.deepEqual(rows("term\nfoo,x"), [["term", "", ""], ["foo", "x", ""]], "a lone word is a term; only a first line with cells is a header");
  assert.deepEqual(parseTermList(""), []);
});

test("term lists merge as the user's own terms", () => {
  const ids = ["n1", "n2", "n3"];
  const base = [
    { id: "d", term: "Kubernetes", aliases: ["K8s"], translation: "old", source: "doc", docId: "x", docName: "x.pdf" },
    { id: "u", term: "cell", translation: "细胞", definition: "unit", source: "user" },
  ];
  const r = mergeTermList(base, parseTermList("K8s = 容器编排\ncell\nCell = \ngene = 基因"), { max: 400, newId: () => ids.shift() });
  assert.deepEqual([r.added, r.updated, r.skipped], [1, 1, 0]);
  const by = (id) => r.entries.find((e) => e.id === id);
  assert.equal(by("d").term, "Kubernetes");
  assert.equal(by("d").translation, "容器编排");
  assert.equal(by("d").source, "user");
  assert.equal(by("d").docId, undefined);
  assert.deepEqual(by("d").aliases, ["K8s"]);
  assert.equal(by("u").translation, "细胞");
  assert.equal(by("u").definition, "unit");
  assert.equal(r.entries[0].term, "gene");
  const full = mergeTermList(base, parseTermList("aa\nbb\ncc"), { max: 3, newId: () => "z" });
  assert.deepEqual([full.added, full.skipped, full.entries.length], [1, 2, 3]);
});

test("term lists: importing an alias or a bare word keeps what the entry has", () => {
  const base = [{ id: "d", term: "Kubernetes", aliases: ["K8s"], translation: "容器编排", definition: "def", source: "doc", docId: "x", docName: "x.pdf" }];
  const r = mergeTermList(base, parseTermList("K8s"), { max: 400, newId: () => "n" });
  assert.deepEqual([r.added, r.updated], [0, 1]);
  assert.deepEqual(
    [r.entries[0].term, r.entries[0].translation, r.entries[0].definition, r.entries[0].source, r.entries[0].docId],
    ["Kubernetes", "容器编排", "def", "user", undefined],
  );
  const again = mergeTermList(r.entries, parseTermList("Kubernetes"), { max: 400, newId: () => "n" });
  assert.deepEqual([again.added, again.updated], [0, 0]);
});

test("term lists: a term name wins over another entry's alias", () => {
  const base = [
    { id: "a", term: "foo", aliases: ["bar"], source: "doc" },
    { id: "b", term: "bar", source: "user" },
  ];
  const r = mergeTermList(base, parseTermList("bar = X"), { max: 400, newId: () => "n" });
  assert.deepEqual([r.added, r.updated, r.entries.length], [0, 1, 2]);
  assert.equal(r.entries.find((e) => e.id === "b").translation, "X");
  assert.equal(r.entries.find((e) => e.id === "a").translation, undefined);
});

test("term lists: separators, tables and headers in odd shapes", () => {
  assert.deepEqual(rows("foo=>bar\nx<=y\nab == cd\nsee https://a.b/?q=1\nqq = https://a.b/?q=1"), [
    ["foo", "bar", ""], ["x<=y", "", ""], ["ab == cd", "", ""], ["see https://a.b/?q=1", "", ""], ["qq", "https://a.b/?q=1", ""],
  ]);
  assert.deepEqual(rows("aa\r\rbb\rcc = 译"), [["aa", "", ""], ["bb", "", ""], ["cc", "译", ""]]);
  assert.deepEqual(rows("\t忽略\nfoo\tbar"), [["foo", "bar", ""]]);
  assert.deepEqual(rows("| term | 译法 |\n| :- | -: |\n| a\\|b | 译 |\n| gene | 基因 |"), [["a|b", "译", ""], ["gene", "基因", ""]]);
  assert.deepEqual(rows("intro line\n| h1 | h2 |\n|---|---|\n| ribosome | 核糖体 |"), [["intro line", "", ""], ["ribosome", "核糖体", ""]]);
  assert.deepEqual(rows("name | 译法\n---|---\nribosome | 核糖体\nplain"), [["ribosome", "核糖体", ""], ["plain", "", ""]]);
  assert.deepEqual(rows("cell,Translation\ngene,基因"), [["gene", "基因", ""]]);
  assert.deepEqual(rows("English,中文\ngene,基因"), [["gene", "基因", ""]]);
});

test("term lists: a very long whitespace run parses quickly", () => {
  const started = Date.now();
  parseTermList(`a${" ".repeat(100_000)}b`);
  parseTermList(`a${" ".repeat(100_000)}= b`);
  assert.ok(Date.now() - started < 1000);
});
