import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("every file the app needs is available offline", () => {
  const listed = [...readFileSync("public/sw.js", "utf8").match(/FILES = \[([^]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const files = readdirSync("public", { recursive: true, withFileTypes: true }).filter(f => f.isFile())
    .map(f => (f.parentPath + "/" + f.name).replaceAll("\\", "/").replace("public", "")).filter(f => f !== "/sw.js");
  assert.deepEqual(listed.map(f => f === "/" ? "/index.html" : f).sort(), files.sort());
});
