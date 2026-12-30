import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { zip, unzip } from "../public/zip.js";

test("a backup reads back exactly", async () => {
  const files = [{ name: "creme-brulee.md", text: "# Crème Brûlée\n\n- ½ cup\n" }, { name: "éclair.md", text: "" }, { name: "photo.jpg", text: "x" }];
  assert.deepEqual(await unzip(zip(files)), files.slice(0, 2));
  assert.deepEqual(await unzip(zip([])), []);
  await assert.rejects(unzip(new Blob(["not a zip"])));
});
test("reads compressed zips", async () => {
  const text = "# Pie\n".repeat(50), data = deflateRawSync(text);
  const b = new Uint8Array(await zip([{ name: "a/pie.md", text: data.toString("latin1").replace(/[^]/g, "x") }]).arrayBuffer());
  // Swap in deflated bytes and mark the entry as compressed.
  b.set(data, 30 + 8); b[8] = 8; b[b.length - 22 - 46 - 8 + 10] = 8;
  assert.deepEqual(await unzip(new Blob([b])), [{ name: "a/pie.md", text }]);
});
