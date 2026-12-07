import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Pasted term lists on the local server, with a data folder of their own.
const dir = mkdtempSync(path.join(tmpdir(), "gloss-glossary-import-"));
process.env.GLOSS_DATA_DIR = dir;
process.env.GLOSS_LIBRARY_DIR = path.join(dir, "library");
// An extracted term already in the glossary when the server starts.
writeFileSync(
  path.join(dir, "glossary.json"),
  JSON.stringify({ entries: [{ id: "doc1", term: "Kubernetes", aliases: ["K8s"], translation: "old", source: "doc", docId: "d", docName: "d.pdf" }] }),
);

const { importTerms, glossary, saveTerm } = await import("../server/glossary.mjs");
const { createApp } = await import("../server/app.mjs");
const server = await new Promise((resolve) => {
  const s = createApp().listen(0, "127.0.0.1", () => resolve(s));
});
test.after(() => server.closeAllConnections() || server.close());

test("import adds terms as the user's and keeps translations the list leaves empty", () => {
  saveTerm({ term: "cell", translation: "细胞", definition: "unit" });
  const r = importTerms("DNA = 脱氧核糖核酸\ncell = 细胞膜内");
  assert.deepEqual(r, { added: 1, updated: 1, skipped: 0 });
  const cell = glossary().entries.find((e) => e.term === "cell");
  assert.equal(cell.translation, "细胞膜内");
  assert.equal(cell.definition, "unit");
  assert.equal(glossary().entries.find((e) => e.term === "DNA").source, "user");
  // A bare line leaves the translation and definition alone.
  assert.deepEqual(importTerms("cell"), { added: 0, updated: 0, skipped: 0 });
  assert.equal(glossary().entries.find((e) => e.term === "cell").translation, "细胞膜内");
});

test("an imported alias pins the extracted term as the user's without renaming it", () => {
  assert.equal(importTerms("K8s").updated, 1);
  let k = glossary().entries.find((e) => e.id === "doc1");
  assert.deepEqual([k.term, k.source, k.translation, k.docId], ["Kubernetes", "user", "old", undefined]);
  assert.equal(importTerms("K8s = 容器编排").updated, 1);
  k = glossary().entries.find((e) => e.id === "doc1");
  assert.deepEqual([k.term, k.translation], ["Kubernetes", "容器编排"]);
});

test("a list with no terms is refused", () => {
  assert.throws(() => importTerms("# only a comment\n\n"), /没有找到术语/);
});

test("the glossary holds at most 400 terms and the import says how many were left out", () => {
  const room = 400 - glossary().entries.length;
  const r = importTerms(Array.from({ length: room + 5 }, (_, i) => `bulk${i}`).join("\n"));
  assert.deepEqual([r.added, r.skipped], [room, 5]);
  assert.equal(glossary().entries.length, 400);
});

test("the import route takes a long list and refuses an empty or oversized one", async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (text) =>
    fetch(`${base}/api/glossary/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  const ok = await post(Array.from({ length: 20_000 }, () => "word").join("\n").slice(0, 199_000));
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(await ok.json()).sort(), ["added", "entries", "skipped", "updated", "version"]);
  assert.equal((await post("  ")).status, 400);
  const none = await fetch(`${base}/api/glossary/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Gloss-Lang": "en" },
    body: JSON.stringify({ text: "# nothing" }),
  });
  assert.equal(none.status, 400);
  assert.match(await none.text(), /No terms found/);
  assert.equal((await post("x".repeat(200_001))).status, 400);
});
