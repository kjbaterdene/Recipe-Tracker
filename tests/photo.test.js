import test from "node:test";
import assert from "node:assert/strict";
import { FULL, dragCrop, turnCrop } from "../public/photo.js";

const round = c => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
test("dragging corners, edges and the box", () => {
  assert.deepEqual(round(dragCrop(FULL, "nw", .2, .1)), { x: .2, y: .1, w: .8, h: .9 });
  assert.deepEqual(round(dragCrop(FULL, "s", .5, -.4)), { x: 0, y: 0, w: 1, h: .6 });
  assert.deepEqual(round(dragCrop({ x: .2, y: .2, w: .5, h: .5 }, "move", 9, -9)), { x: .5, y: 0, w: .5, h: .5 });
});
test("a crop can't leave the photo or vanish", () => {
  assert.deepEqual(round(dragCrop(FULL, "se", 5, 5)), FULL);
  assert.deepEqual(round(dragCrop(FULL, "e", -5, 0)), { x: 0, y: 0, w: .05, h: 1 });
});
test("four turns bring a crop back", () => {
  const c = { x: .1, y: .2, w: .3, h: .4 };
  assert.deepEqual(round(turnCrop(c)), { x: .4, y: .1, w: .4, h: .3 });
  assert.deepEqual(round(turnCrop(turnCrop(turnCrop(turnCrop(c))))), c);
});
