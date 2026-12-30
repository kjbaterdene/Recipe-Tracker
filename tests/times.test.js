import test from "node:test";
import assert from "node:assert/strict";
import { findTimes, stepName, sayTime, countdown } from "../public/times.js";

test("finds times", () => {
  for (const [text, want] of Object.entries({ "Bake for 20 minutes.": [1200], "Bake 20 to 25 minutes": [1200], "Bake 20-25 min.": [1200], "Roast 1 1/2 hours": [5400], "Roast 1½ hrs": [5400], "Cook 1 hour and 15 minutes": [4500], "Cook 1 hr 15 min": [4500], "Beat 30 seconds": [30], "Chill half an hour": [1800], "Rest an hour": [3600], "Boil 1 minute, then simmer 10 minutes": [60, 600], "Bake 20 [?] minutes": [1200],
    "Chill 30 minutes to 1 hour": [1800, 3600], "A 5-minute rest": [300], "Bake at 350°F": [], "Stir a second time": [], "Add 2 cups": [], "Makes 24 minis": [], "Cut into 1/2 inch pieces": [] }))
    assert.deepEqual(findTimes(text).map(t => t.seconds), want, text);
});
test("names a timer after what's happening", () => {
  for (const [text, want] of Object.entries({ "Bake for 20 minutes.": "Baking", "Cook, stirring often, for 5 minutes.": "Cooking", "Reduce the heat and simmer for 20 minutes.": "Simmering", "Fry until golden brown, about 5 minutes.": "Frying", "Cook over medium-high heat for 5 minutes.": "Cooking", "Cover and let rise until doubled, 1 hour.": "Rising", "Preheat the oven. Mix well. Let the dough rest 10 minutes.": "Resting",
    "Put it in the fridge for 2 hours.": "Chilling", "Remove from the oven and cool in the pan 10 minutes.": "Cooling", "After 10 minutes, stir.": "Stirring", "Set aside for 10 minutes.": "Resting", "Sauté the onions 5 minutes.": "Sautéing", "Bake the pie. 40 minutes should do it.": "Baking", "Wait 5 minutes.": "Step 3", "Whip the heavy cream for 3 minutes.": "Whisking", "Bring to a boil and cook the pasta 9 minutes.": "Cooking" }))
    assert.equal(stepName(text, findTimes(text)[0].start, 3), want, text);
});
test("says times", () => {
  assert.deepEqual([1200, 4500, 30, 3600, 90].map(sayTime), ["20 min", "1 hr 15 min", "30 sec", "1 hr", "1 min 30 sec"]);
  assert.deepEqual([0, 65, 3600, 3725].map(countdown), ["0:00", "1:05", "1:00:00", "1:02:05"]);
});
